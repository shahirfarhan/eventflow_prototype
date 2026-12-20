// app/dashboard/bookings/[bookingId]/invoice/page.tsx
import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { PrintButton } from "./print-button"
import { parseAddOns } from "@/lib/add-ons"

/**
 * Printable A4 invoice for a COMPLETED booking.
 * Open to the vendor and planner on the booking (and admins).
 * "Download PDF" uses the browser's print dialog → Save as PDF.
 */

export const metadata: Metadata = { title: "Invoice · Gaffers" }

const TZ = "Asia/Kuala_Lumpur"

const money = (v: unknown) =>
  `RM ${Number(v ?? 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const day = (d: Date | null | undefined, opts?: Intl.DateTimeFormatOptions) =>
  d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TZ, ...opts }) : null

const dayTime = (d: Date | null | undefined) =>
  d
    ? d.toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: TZ,
      })
    : null

function hoursBetween(start?: string | null, end?: string | null) {
  const re = /^([01]\d|2[0-3]):[0-5]\d$/
  if (!start || !end || !re.test(start) || !re.test(end)) return null
  const [sh, sm] = start.split(":").map(Number)
  const [eh, em] = end.split(":").map(Number)
  const mins = eh * 60 + em - (sh * 60 + sm)
  return mins > 0 ? mins / 60 : null
}

const label: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "#6b645c",
  marginBottom: 6,
}

export default async function InvoicePage({ params }: { params: Promise<{ bookingId: string }> }) {
  const session = await auth()
  if (!session?.user?.id) redirect("/login")

  const { bookingId } = await params

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      status: true,
      price: true,
      date: true,
      startTime: true,
      endTime: true,
      location: true,
      guests: true,
      quantity: true, // units or days ordered (fixed-price / per-day services)
      addOns: true, // extras picked, with the prices at booking time
      organizerId: true,
      paymentVerifiedAt: true,
      // Deposit (only set when the service required one)
      depositPercent: true,
      depositAmount: true,
      depositPaidAt: true,
      vendorCompletedAt: true,
      organizerCompletedAt: true,
      event: {
        select: {
          title: true,
          organizerId: true,
          organizer: { select: { name: true, email: true } },
        },
      },
      vendor: {
        select: {
          businessName: true,
          userId: true,
          phoneNumber: true,
          location: true,
          user: { select: { email: true } },
        },
      },
      service: {
        select: { name: true, pricingModel: true, basePrice: true, includedItems: true },
      },
      package: { select: { name: true } },
    },
  })

  if (!booking) notFound()

  const userId = session.user.id
  const plannerId = booking.event?.organizerId ?? booking.organizerId
  const isVendor = booking.vendor?.userId === userId
  const isPlanner = plannerId === userId
  const isAdmin = session.user.role === "ADMIN"
  if (!isVendor && !isPlanner && !isAdmin) notFound()

  if (booking.status !== "COMPLETED") {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Invoice not available yet</h1>
        <p className="mt-2 text-muted-foreground">
          An invoice can be generated once both the vendor and the planner have marked the booking complete.
        </p>
        <Link href="/dashboard/bookings" className="mt-6 inline-block font-semibold text-primary underline">
          Back to bookings
        </Link>
      </div>
    )
  }

  /* ---------- Numbers ---------- */
  const total = Number(booking.price ?? 0)
  // Deposit + balance split (only when a deposit was paid)
  const depositAmt = booking.depositPaidAt ? Number(booking.depositAmount ?? 0) : 0
  const balanceAmt = Math.max(0, Math.round((total - depositAmt) * 100) / 100)
  const amountPaid = (booking.paymentVerifiedAt ? balanceAmt : 0) + depositAmt
  // The booking price includes add-ons; split them out into their own lines
  const addOnLines = parseAddOns(booking.addOns)
  const addOnSum = addOnLines.reduce((s, a) => s + a.price, 0)
  const serviceTotal = Math.max(0, total - addOnSum)
  const model = booking.service?.pricingModel ?? "FIXED"
  const base = Number(booking.service?.basePrice ?? 0)
  const hours = hoursBetween(booking.startTime, booking.endTime)
  const close = (a: number, b: number) => Math.abs(a - b) < 0.01

  // Show qty × unit price when it matches the booked price; otherwise 1 × serviceTotal
  let qty = 1
  let unit = serviceTotal
  let qtyLabel = "1"
  if (model === "PER_PAX" && booking.guests && base > 0 && close(base * booking.guests, serviceTotal)) {
    qty = booking.guests
    unit = base
    qtyLabel = `${qty} pax`
  } else if ((model === "FIXED" || model === "PER_DAY") && booking.quantity && booking.quantity > 1) {
    // e.g. 4 air coolers × RM 180, or 3 days × RM 500
    qty = booking.quantity
    unit = serviceTotal / qty
    qtyLabel = model === "PER_DAY" ? `${qty} days` : `${qty}`
  } else if (model === "PER_HOUR" && hours && base > 0 && close(Math.round(base * hours), serviceTotal)) {
    qty = hours
    unit = base
    qtyLabel = `${hours % 1 ? hours.toFixed(1) : hours} hr`
  }

  /* ---------- Labels ---------- */
  const completedAt =
    [booking.vendorCompletedAt, booking.organizerCompletedAt]
      .filter(Boolean)
      .sort((a, b) => b!.getTime() - a!.getTime())[0] ??
    booking.paymentVerifiedAt ??
    booking.date
  const year = (completedAt ?? new Date()).toLocaleDateString("en-GB", { year: "numeric", timeZone: TZ })
  const invoiceNo = `INV-${year}-${booking.id.slice(-6).toUpperCase()}`
  const bookingRef = `#BK-${booking.id.slice(-5).toUpperCase()}`

  const plannerName = booking.event?.organizer?.name ?? "Planner"
  const plannerEmail = booking.event?.organizer?.email
  const vendorName = booking.vendor?.businessName ?? "Vendor"
  const vendorEmail = booking.vendor?.user?.email
  const itemName = [booking.service?.name, booking.package?.name].filter(Boolean).join(" · ") || "Booked service"
  const included = (booking.service?.includedItems ?? []).filter(Boolean)
  const time = booking.startTime ? (booking.endTime ? `${booking.startTime} – ${booking.endTime}` : booking.startTime) : null
  const eventLine = [
    day(booking.date, { weekday: "short" }),
    time,
    booking.location,
    booking.guests ? `${booking.guests} guests` : null,
  ]
    .filter(Boolean)
    .join(" · ")

  const monthShort = booking.date?.toLocaleDateString("en-GB", { month: "short", timeZone: TZ }).toUpperCase()
  const dayNum = booking.date?.toLocaleDateString("en-GB", { day: "numeric", timeZone: TZ })

  return (
    <div className="invoice-shell" style={{ background: "#f4f2ee", minHeight: "100vh", padding: "24px 16px 48px" }}>
      {/* Print setup: A4, hide everything except the invoice */}
      <style>{`
        @page { size: A4; margin: 0; }
        @media print {
          body * { visibility: hidden !important; }
          .invoice-sheet, .invoice-sheet * { visibility: visible !important; }
          .invoice-sheet { position: absolute; left: 0; top: 0; width: 210mm !important; min-height: 297mm;
            margin: 0 !important; box-shadow: none !important; border: none !important; border-radius: 0 !important; }
          .no-print { display: none !important; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      {/* Toolbar */}
      <div
        className="no-print"
        style={{
          maxWidth: 794,
          margin: "0 auto 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <Link
          href="/dashboard/bookings"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to bookings
        </Link>
        <PrintButton />
      </div>

      {/* ============ A4 SHEET ============ */}
      <div
        className="invoice-sheet"
        style={{
          maxWidth: 794,
          margin: "0 auto",
          background: "#fff",
          color: "#1c1917",
          borderRadius: 8,
          boxShadow: "0 1px 3px rgba(0,0,0,0.08), 0 8px 24px rgba(0,0,0,0.06)",
          padding: "56px 56px 40px",
          boxSizing: "border-box",
          fontSize: 13,
          lineHeight: 1.5,
          display: "flex",
          flexDirection: "column",
          minHeight: 1000,
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/gaffers_logo.png" alt="" style={{ width: 36, height: 36, borderRadius: 8 }} />
            <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em" }}>Gaffers</span>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1 }}>INVOICE</div>
            <div style={{ marginTop: 6, fontSize: 12, color: "#6b645c" }}>{invoiceNo}</div>
          </div>
        </div>

        {/* Parties */}
        <div
          style={{
            marginTop: 40,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 24,
          }}
        >
          <div>
            <div style={label}>Billed to</div>
            <div style={{ fontWeight: 700 }}>{plannerName}</div>
            {plannerEmail && <div style={{ color: "#57534e" }}>{plannerEmail}</div>}
          </div>
          <div>
            <div style={label}>From</div>
            <div style={{ fontWeight: 700 }}>{vendorName}</div>
            {vendorEmail && <div style={{ color: "#57534e" }}>{vendorEmail}</div>}
            {booking.vendor?.phoneNumber && <div style={{ color: "#57534e" }}>{booking.vendor.phoneNumber}</div>}
            {booking.vendor?.location && <div style={{ color: "#57534e" }}>{booking.vendor.location}</div>}
          </div>
          <div>
            <div style={label}>Details</div>
            <div>Issued: {day(completedAt)}</div>
            <div>Booking: {bookingRef}</div>
            {depositAmt > 0 && <div>Deposit paid: {day(booking.depositPaidAt)}</div>}
            {booking.paymentVerifiedAt && (
              <div>
                {depositAmt > 0 ? "Balance paid" : "Paid"}: {day(booking.paymentVerifiedAt)}
              </div>
            )}
          </div>
        </div>

        {/* Event */}
        <div
          style={{
            marginTop: 32,
            background: "#f6f4f0",
            borderRadius: 14,
            padding: "16px 18px",
            display: "flex",
            alignItems: "center",
            gap: 16,
          }}
        >
          {booking.date && (
            <div
              style={{
                background: "#fff",
                borderRadius: 10,
                padding: "6px 12px",
                textAlign: "center",
                lineHeight: 1.1,
                flexShrink: 0,
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 700, color: "#6b645c" }}>{monthShort}</div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{dayNum}</div>
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{/* Event names are private to the planner; the vendor sees the service */}
              {isVendor ? booking.service?.name ?? booking.package?.name ?? "Event" : booking.event?.title ?? "Event"}</div>
            {eventLine && <div style={{ color: "#6b645c", fontSize: 12 }}>{eventLine}</div>}
          </div>
        </div>

        {/* Line items */}
        <table style={{ width: "100%", marginTop: 32, borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: "2px solid #1c1917" }}>
              <th style={{ ...label, textAlign: "left", padding: "0 0 8px" }}>Description</th>
              <th style={{ ...label, textAlign: "right", padding: "0 0 8px", width: 70 }}>Qty</th>
              <th style={{ ...label, textAlign: "right", padding: "0 0 8px", width: 120 }}>Unit price</th>
              <th style={{ ...label, textAlign: "right", padding: "0 0 8px", width: 120 }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: "1px solid #ece7df", verticalAlign: "top" }}>
              <td style={{ padding: "14px 16px 14px 0" }}>
                <div style={{ fontWeight: 700 }}>{itemName}</div>
                {included.length > 0 && (
                  <div style={{ color: "#6b645c", fontSize: 12, marginTop: 2 }}>
                    Includes: {included.join(" · ")}
                  </div>
                )}
              </td>
              <td style={{ padding: "14px 0", textAlign: "right", whiteSpace: "nowrap" }}>{qtyLabel}</td>
              <td style={{ padding: "14px 0", textAlign: "right", whiteSpace: "nowrap" }}>{money(unit)}</td>
              <td style={{ padding: "14px 0", textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>
                {money(serviceTotal)}
              </td>
            </tr>
            {addOnLines.map((a) => (
              <tr key={a.id} style={{ borderBottom: "1px solid #ece7df", verticalAlign: "top" }}>
                <td style={{ padding: "12px 16px 12px 0" }}>
                  <div style={{ fontWeight: 600 }}>{a.name}</div>
                  <div style={{ color: "#6b645c", fontSize: 12 }}>Add-on</div>
                </td>
                <td style={{ padding: "12px 0", textAlign: "right" }}>1</td>
                <td style={{ padding: "12px 0", textAlign: "right", whiteSpace: "nowrap" }}>{money(a.price)}</td>
                <td style={{ padding: "12px 0", textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>
                  {money(a.price)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 24 }}>
          <div style={{ width: "100%", maxWidth: 320 }}>
            <Row k="Subtotal" v={money(total)} />
            <div style={{ borderTop: "1px solid #ece7df", margin: "8px 0" }} />
            <Row k="Total" v={money(total)} bold />
            {depositAmt > 0 && (
              <Row
                k={`Deposit${booking.depositPercent ? ` (${booking.depositPercent}%)` : ""} · ${day(booking.depositPaidAt)}`}
                v={`− ${money(depositAmt)}`}
                color="#2f6b4a"
              />
            )}
            {booking.paymentVerifiedAt && (
              <Row
                k={`${depositAmt > 0 ? "Balance paid" : "Paid"} · ${day(booking.paymentVerifiedAt)}`}
                v={`− ${money(depositAmt > 0 ? balanceAmt : total)}`}
                color="#2f6b4a"
              />
            )}
            <div
              style={{
                marginTop: 10,
                background: "#f6f4f0",
                borderRadius: 12,
                padding: "12px 14px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
              }}
            >
              <span style={{ fontWeight: 700 }}>Balance due</span>
              <span style={{ fontSize: 22, fontWeight: 800 }}>
                {money(Math.max(0, total - amountPaid))}
              </span>
            </div>
          </div>
        </div>

        {/* Paid stamp + completion note */}
        <div style={{ marginTop: 36, display: "flex", alignItems: "center", gap: 18 }}>
          {booking.paymentVerifiedAt && (
            <div
              style={{
                border: "3px solid #2f6b4a",
                color: "#2f6b4a",
                borderRadius: 10,
                padding: "6px 16px",
                fontWeight: 800,
                fontSize: 22,
                letterSpacing: "0.08em",
                transform: "rotate(-4deg)",
                flexShrink: 0,
              }}
            >
              PAID
            </div>
          )}
          <p style={{ margin: 0, color: "#57534e", fontSize: 12 }}>
            Service marked complete by {vendorName}
            {booking.vendorCompletedAt ? ` (${dayTime(booking.vendorCompletedAt)})` : ""} and by the planner
            {booking.organizerCompletedAt ? ` (${dayTime(booking.organizerCompletedAt)})` : ""}.
          </p>
        </div>

        {/* Footer */}
        <div
          style={{
            marginTop: "auto",
            paddingTop: 40,
            display: "flex",
            justifyContent: "space-between",
            gap: 16,
            fontSize: 11,
            color: "#78716c",
          }}
        >
          <div style={{ borderTop: "1px solid #ece7df", paddingTop: 12, flex: 1, display: "flex", justifyContent: "space-between", gap: 16 }}>
            <span>Issued through Gaffers on behalf of {vendorName}. Keep this invoice for your records.</span>
            <span style={{ whiteSpace: "nowrap" }}>gaffersapp.com</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function Row({ k, v, bold, color }: { k: string; v: string; bold?: boolean; color?: string }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 16,
        padding: "3px 0",
        fontWeight: bold ? 700 : 400,
        color: color ?? (bold ? "#1c1917" : "#57534e"),
      }}
    >
      <span>{k}</span>
      <span style={{ whiteSpace: "nowrap" }}>{v}</span>
    </div>
  )
}

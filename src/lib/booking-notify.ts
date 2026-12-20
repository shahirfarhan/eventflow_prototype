import { prisma } from "@/lib/prisma"

/**
 * In-app notifications (the bell) for the payment and completion steps of a booking.
 * Each function only needs the booking id: it looks up who to tell.
 * Never throws, so it can't break the request that calls it.
 *
 *   notifyPaymentMade(bookingId, part)      → vendor:  planner uploaded a receipt (deposit / balance / full)
 *   notifyPaymentVerified(bookingId, part)  → planner: vendor verified it (and what's due next)
 *   notifyMarkedComplete(bookingId, by)     → the other side: "X marked the booking complete"
 *   notifyCancelled(bookingId, by, reason)  → the other side: "X cancelled the booking"
 *
 * (Emails to vendors/planners are switched off for now. To turn them on later,
 *  import emailUser from "@/lib/user-email" and call it in send().)
 */

type Party = "VENDOR" | "ORGANIZER"
export type PaymentPart = "DEPOSIT" | "BALANCE" | "FULL"

async function loadBooking(bookingId: string) {
  return prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      price: true,
      organizerId: true,
      depositAmount: true,
      depositPercent: true,
      paymentDueAt: true,
      event: {
        select: {
          title: true,
          organizerId: true,
          organizer: { select: { name: true, email: true } },
        },
      },
      vendor: { select: { userId: true, businessName: true } },
      service: { select: { name: true } },
    },
  })
}

type LoadedBooking = NonNullable<Awaited<ReturnType<typeof loadBooking>>>

const plannerId = (b: LoadedBooking) => b.event?.organizerId ?? b.organizerId
const plannerName = (b: LoadedBooking) =>
  b.event?.organizer?.name ?? b.event?.organizer?.email ?? "The planner"
const vendorName = (b: LoadedBooking) => b.vendor?.businessName ?? "The vendor"
/** For the vendor: just the service (event names are private to planners) */
const whatForVendor = (b: LoadedBooking) => b.service?.name ?? "the booking"
const what = (b: LoadedBooking) =>
  [b.service?.name, b.event?.title ? `for ${b.event.title}` : null].filter(Boolean).join(" ") ||
  "your booking"
const rm = (v: unknown) => `RM ${Number(v ?? 0).toLocaleString("en-MY", { maximumFractionDigits: 2 })}`
const day = (d: Date | null | undefined) =>
  d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" }) : null

const depositOf = (b: LoadedBooking) => Number(b.depositAmount ?? 0)
const balanceOf = (b: LoadedBooking) => Math.max(0, Number(b.price ?? 0) - depositOf(b))

async function send(
  bookingId: string,
  build: (b: LoadedBooking) => Array<{ userId: string | null | undefined; type: string; title: string; message: string }>
) {
  try {
    const booking = await loadBooking(bookingId)
    if (!booking) return
    const rows = build(booking).filter((r): r is typeof r & { userId: string } => Boolean(r.userId))
    if (rows.length === 0) return
    await prisma.notification.createMany({
      data: rows.map((r) => ({ ...r, bookingId })),
    })
  } catch (err) {
    console.error("[booking-notify]", err)
  }
}

/** Planner uploaded a receipt → tell the vendor to check it */
export function notifyPaymentMade(bookingId: string, part: PaymentPart = "FULL") {
  return send(bookingId, (b) => {
    const amount = part === "DEPOSIT" ? depositOf(b) : part === "BALANCE" ? balanceOf(b) : Number(b.price ?? 0)
    const label =
      part === "DEPOSIT"
        ? `the ${b.depositPercent ?? ""}% deposit (${rm(amount)})`.replace("the % ", "the ")
        : part === "BALANCE"
          ? `the remaining balance (${rm(amount)})`
          : rm(amount)
    return [
      {
        userId: b.vendor?.userId,
        type: "PAYMENT_MADE",
        title: part === "DEPOSIT" ? "Deposit received" : part === "BALANCE" ? "Balance received" : "Payment received",
        message: `${plannerName(b)} has paid ${label} for ${whatForVendor(b)}. Please check the receipt and verify the payment.`,
      },
    ]
  })
}

/** Vendor verified the payment → tell the planner (and what's due next) */
export function notifyPaymentVerified(bookingId: string, part: PaymentPart = "FULL") {
  return send(bookingId, (b) => {
    if (part === "DEPOSIT") {
      const due = day(b.paymentDueAt)
      return [
        {
          userId: plannerId(b),
          type: "PAYMENT_VERIFIED",
          title: "Deposit confirmed",
          message: `${vendorName(b)} has confirmed your ${rm(depositOf(b))} deposit for ${what(b)}. The remaining ${rm(
            balanceOf(b),
          )} is due ${due ? `by ${due}` : "before the event"}.`,
        },
      ]
    }
    return [
      {
        userId: plannerId(b),
        type: "PAYMENT_VERIFIED",
        title: part === "BALANCE" ? "Fully paid" : "Payment verified",
        message:
          part === "BALANCE"
            ? `${vendorName(b)} has confirmed your final payment for ${what(b)}. The booking is now fully paid. Once the service is done, you can both mark it complete.`
            : `${vendorName(b)} has verified your payment of ${rm(b.price)} for ${what(b)}. Once the service is done, you can both mark the booking complete.`,
      },
    ]
  })
}

/**
 * One side marked the booking complete → tell the OTHER side.
 * completed = true when this click was the second one (booking is now COMPLETED).
 */
export function notifyMarkedComplete(bookingId: string, by: Party, completed = false) {
  return send(bookingId, (b) => {
    const actor = by === "ORGANIZER" ? plannerName(b) : vendorName(b)
    const userId = by === "ORGANIZER" ? b.vendor?.userId : plannerId(b)
    return [
      completed
        ? {
            userId,
            type: "BOOKING_COMPLETED",
            title: "Booking completed",
            message: `${actor} has also marked ${by === "ORGANIZER" ? whatForVendor(b) : what(b)} as complete, so the booking is now completed.`,
          }
        : {
            userId,
            type: "BOOKING_MARKED_COMPLETE",
            title: by === "ORGANIZER" ? "Planner marked booking complete" : "Vendor marked booking complete",
            message: `${actor} has marked ${by === "ORGANIZER" ? whatForVendor(b) : what(b)} as complete. Mark it complete too to finish the booking.`,
          },
    ]
  })
}

/** A booking was cancelled → tell the OTHER side */
export function notifyCancelled(bookingId: string, by: Party, reason?: string | null) {
  return send(bookingId, (b) => {
    const actor = by === "ORGANIZER" ? plannerName(b) : vendorName(b)
    const userId = by === "ORGANIZER" ? b.vendor?.userId : plannerId(b)
    const why = reason?.trim() ? `\n\nReason: ${reason.trim()}` : ""
    return [
      {
        userId,
        type: "BOOKING_CANCELLED",
        title: by === "ORGANIZER" ? "Planner cancelled a booking" : "Vendor cancelled a booking",
        message: `${actor} has cancelled ${by === "ORGANIZER" ? whatForVendor(b) : what(b)}.${why}`,
      },
    ]
  })
}

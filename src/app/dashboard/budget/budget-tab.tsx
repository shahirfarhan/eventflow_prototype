// app/dashboard/budget/budget-tab.tsx
import { amountPaid, paymentStage } from "@/lib/deposit"
import Link from "next/link"
import { CalendarPlus } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { dateLocale, getDictionary, type Locale } from "@/lib/i18n"
import { BUSINESS_TYPES } from "@/lib/business-types"
import BudgetView, { type BudgetData } from "./budget-view"

/**
 * Planner's Budget tab: for one event, what's planned, booked and paid,
 * per category, plus payments due and receipts/invoices.
 */

const TZ = "Asia/Kuala_Lumpur"
const BOOKED = ["ACCEPTED", "PAYMENT_PENDING", "PAID", "COMPLETED"] // counts as booked

export async function BudgetTab({
  userId,
  eventId: wantedId,
  locale,
}: {
  userId: string
  eventId?: string
  locale: Locale
}) {
  const dict = getDictionary(locale)
  const t = dict.budget
  const dl = dateLocale(locale)

  const events = await prisma.event.findMany({
    where: { organizerId: userId },
    orderBy: { date: "asc" },
    select: { id: true, title: true, date: true },
  })

  if (events.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-10 text-center">
        <p className="font-semibold">{t.noEvents}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t.noEventsDesc}</p>
        <Link
          href="/dashboard/events/new"
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          <CalendarPlus className="h-4 w-4" />
          {t.createEvent}
        </Link>
      </div>
    )
  }

  // Chosen event, else the next upcoming one, else the latest
  const now = Date.now()
  const chosen =
    events.find((e) => e.id === wantedId) ??
    events.find((e) => e.date.getTime() >= now - 24 * 3600 * 1000) ??
    events[events.length - 1]

  const [event, bookings, categories, expenses] = await Promise.all([
    prisma.event.findUnique({
      where: { id: chosen.id },
      select: { id: true, title: true, date: true, budget: true, budgetMin: true, budgetMax: true },
    }),
    prisma.booking.findMany({
      where: { eventId: chosen.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        status: true,
        price: true,
        date: true,
        paymentReceiptUrl: true,
        paymentVerifiedAt: true,
        paymentDueAt: true,
        depositAmount: true,
        depositPaidAt: true,
        depositDueAt: true,
        depositReceiptUrl: true,
        vendorCompletedAt: true,
        organizerCompletedAt: true,
        vendor: { select: { businessName: true, category: true } },
        service: { select: { name: true } },
        package: { select: { name: true } },
      },
    }),
    prisma.budgetCategory.findMany({
      where: { eventId: chosen.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { name: true, planned: true },
    }),
    prisma.budgetExpense.findMany({
      where: { eventId: chosen.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, category: true, amount: true, receiptUrl: true, createdAt: true },
    }),
  ])

  if (!event) return null

  /* ---------- Per-category totals ---------- */
  type Row = BudgetData["rows"][number]
  const rows = new Map<string, Row>()
  const row = (name: string): Row => {
    let r = rows.get(name)
    if (!r) {
      r = { name, planned: 0, booked: 0, paid: 0, vendors: [], ownExpense: false, chosen: false }
      rows.set(name, r)
    }
    return r
  }

  // Categories the planner picked in "Edit budget" (even with no amount yet)
  for (const c of categories) {
    const r = row(c.name)
    r.planned = Number(c.planned)
    r.chosen = true
  }

  for (const b of bookings) {
    if (!BOOKED.includes(b.status)) continue
    const r = row(b.vendor?.category || t.other)
    const price = Number(b.price ?? 0)
    r.booked += price
    r.paid += amountPaid(b) // full price once verified, or just the deposit so far
    const name = b.vendor?.businessName
    if (name && !r.vendors.includes(name)) r.vendors.push(name)
  }

  for (const e of expenses) {
    const r = row(e.category)
    r.booked += Number(e.amount)
    r.paid += Number(e.amount) // own expenses are already paid
    r.ownExpense = true
  }

  // Business-type order first, anything else after
  const order = (n: string) => {
    const i = (BUSINESS_TYPES as readonly string[]).indexOf(n)
    return i === -1 ? 999 : i
  }
  const plannedOrder = new Map(categories.map((c, i) => [c.name, i]))
  const rowList = [...rows.values()].sort(
    (a, b) =>
      (plannedOrder.get(a.name) ?? 500 + order(a.name)) - (plannedOrder.get(b.name) ?? 500 + order(b.name))
  )

  /* ---------- Totals ---------- */
  const plannedSum = rowList.reduce((s, r) => s + r.planned, 0)
  const bookedSum = rowList.reduce((s, r) => s + r.booked, 0)
  const paidSum = rowList.reduce((s, r) => s + r.paid, 0)
  const savedTotal = Number(event.budget ?? 0) || Number(event.budgetMax ?? 0) || 0
  const total = savedTotal || plannedSum

  const plannedCats = rowList.filter((r) => r.chosen)
  const bookedCats = plannedCats.filter((r) => r.booked > 0)

  /* ---------- Payments due ---------- */
  const due = bookings
    .filter((b) => b.status === "ACCEPTED" || b.status === "PAYMENT_PENDING")
    .map((b) => {
      // With a deposit, only the part due right now (deposit, then balance)
      const { amount, part } = paymentStage(b)
      const partLabel =
        part === "DEPOSIT" ? "Deposit" : part === "BALANCE" ? (locale === "ms" ? "Baki" : "Balance") : null
      const dueAt = part === "DEPOSIT" ? b.depositDueAt : b.paymentDueAt
      const when = dueAt ?? b.date
      return {
        id: b.id,
        name: [b.service?.name, b.package?.name, partLabel].filter(Boolean).join(" · ") || t.booking,
        vendor: b.vendor?.businessName ?? "",
        amount: amount || Number(b.price ?? 0),
        date: when ? when.toLocaleDateString(dl, { day: "numeric", month: "short", timeZone: TZ }) : null,
        waiting: b.status === "PAYMENT_PENDING",
      }
    })
  const toPay = due.filter((d) => !d.waiting)

  /* ---------- Receipts & invoices ---------- */
  const docs: BudgetData["docs"] = []
  for (const b of bookings) {
    const vendor = b.vendor?.businessName ?? ""
    const amount = Number(b.price ?? 0)
    // Deposit receipt (kept until the booking is completed and has its invoice)
    if (b.depositReceiptUrl && b.status !== "COMPLETED" && BOOKED.includes(b.status)) {
      docs.push({
        key: `dep-${b.id}`,
        kind: "receipt",
        title: [[b.service?.name, b.package?.name].filter(Boolean).join(" · ") || t.booking, "Deposit"].join(" · "),
        subtitle: vendor,
        amount: Number(b.depositAmount ?? 0),
        href: b.depositReceiptUrl,
      })
    }
    if (b.status === "COMPLETED") {
      // Same number as the invoice page
      const completedAt =
        [b.vendorCompletedAt, b.organizerCompletedAt]
          .filter(Boolean)
          .sort((x, y) => y!.getTime() - x!.getTime())[0] ??
        b.paymentVerifiedAt ??
        b.date
      const year = (completedAt ?? new Date()).toLocaleDateString("en-GB", { year: "numeric", timeZone: TZ })
      docs.push({
        key: `inv-${b.id}`,
        kind: "invoice",
        title: `INV-${year}-${b.id.slice(-6).toUpperCase()}`,
        subtitle: vendor,
        amount,
        href: `/dashboard/bookings/${b.id}/invoice`,
      })
    } else if (b.paymentReceiptUrl && (b.status === "PAID" || b.status === "PAYMENT_PENDING")) {
      docs.push({
        key: `rcp-${b.id}`,
        kind: "receipt",
        title: [b.service?.name, b.package?.name].filter(Boolean).join(" · ") || t.booking,
        subtitle: vendor,
        // With a deposit, this receipt is for the balance only
        amount: b.depositPaidAt ? Math.max(0, amount - Number(b.depositAmount ?? 0)) : amount,
        href: b.paymentReceiptUrl,
      })
    }
  }

  const data: BudgetData = {
    events: events.map((e) => ({
      id: e.id,
      label: `${e.title} · ${e.date.toLocaleDateString(dl, { day: "numeric", month: "short", year: "numeric", timeZone: TZ })}`,
    })),
    eventId: event.id,
    hasSavedTotal: savedTotal > 0,
    total,
    planned: plannedSum,
    booked: bookedSum,
    paid: paidSum,
    vendorsBooked: bookedCats.length,
    categoriesPlanned: plannedCats.length,
    rows: rowList,
    due,
    nextPayment: toPay.length ? { amount: toPay.reduce((s, d) => s + d.amount, 0), count: toPay.length } : null,
    docs,
    expenses: expenses.map((e) => ({
      id: e.id,
      name: e.name,
      category: e.category,
      amount: Number(e.amount),
      receiptUrl: e.receiptUrl,
    })),
    // Only the app's categories (same list as vendor sign-up), plus "Other"
    categoryOptions: Array.from(new Set<string>([...BUSINESS_TYPES, t.other])),
  }

  return <BudgetView data={data} locale={locale} />
}

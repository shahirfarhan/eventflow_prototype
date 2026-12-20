/**
 * Deposits: a vendor can ask for part of the price up front (e.g. 10%) soon after accepting,
 * with the rest (the balance) due before the event.
 *
 * Booking statuses stay the same; the deposit fields say which payment is due:
 *   ACCEPTED, deposit not paid          → planner pays the DEPOSIT
 *   PAYMENT_PENDING, deposit not paid   → vendor checks the DEPOSIT receipt
 *   ACCEPTED, deposit paid              → planner pays the BALANCE
 *   PAYMENT_PENDING, deposit paid       → vendor checks the BALANCE receipt
 *   PAID / COMPLETED                    → fully paid
 * Bookings without a deposit work exactly as before (one FULL payment).
 */

export const DEPOSIT_PERCENT_OPTIONS = [5, 10, 15, 20, 25, 30, 40, 50] as const
export const DEPOSIT_DUE_OPTIONS = [1, 2, 3, 5, 7, 14] as const

export const roundRM = (v: number) => Math.round(v * 100) / 100

export function depositFor(total: number, percent: number | null | undefined) {
  if (!percent || percent <= 0) return 0
  return roundRM((total * Math.min(percent, 90)) / 100)
}

export type PaymentStage =
  | "DEPOSIT_DUE"
  | "DEPOSIT_CHECKING"
  | "BALANCE_DUE"
  | "BALANCE_CHECKING"
  | "FULL_DUE"
  | "FULL_CHECKING"
  | "PAID"
  | null

type Payable = {
  status: string
  price?: number | string | null
  depositAmount?: number | null
  depositPaidAt?: string | Date | null
}

export const hasDeposit = (b: Payable) => Number(b.depositAmount ?? 0) > 0

/** Which payment is due (or being checked) right now, and for how much */
export function paymentStage(b: Payable): { stage: PaymentStage; amount: number; part: "DEPOSIT" | "BALANCE" | "FULL" | null } {
  const total = Number(b.price ?? 0)
  const deposit = Number(b.depositAmount ?? 0)
  const withDeposit = deposit > 0
  const depositPaid = Boolean(b.depositPaidAt)
  const balance = roundRM(Math.max(0, total - deposit))

  if (b.status === "PAID" || b.status === "COMPLETED") return { stage: "PAID", amount: 0, part: null }
  if (b.status === "ACCEPTED") {
    if (withDeposit && !depositPaid) return { stage: "DEPOSIT_DUE", amount: deposit, part: "DEPOSIT" }
    if (withDeposit) return { stage: "BALANCE_DUE", amount: balance, part: "BALANCE" }
    return { stage: "FULL_DUE", amount: total, part: "FULL" }
  }
  if (b.status === "PAYMENT_PENDING") {
    if (withDeposit && !depositPaid) return { stage: "DEPOSIT_CHECKING", amount: deposit, part: "DEPOSIT" }
    if (withDeposit) return { stage: "BALANCE_CHECKING", amount: balance, part: "BALANCE" }
    return { stage: "FULL_CHECKING", amount: total, part: "FULL" }
  }
  return { stage: null, amount: 0, part: null }
}

/** How much has actually been paid and verified so far */
export function amountPaid(b: Payable) {
  if (b.status === "PAID" || b.status === "COMPLETED") return Number(b.price ?? 0)
  return b.depositPaidAt ? Number(b.depositAmount ?? 0) : 0
}

/** End of the day, N days from now, in Malaysia time (deposit deadline after accepting) */
export function depositDueFromNow(days: number | null | undefined, now = new Date()) {
  if (!days || days <= 0) return null
  const key = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
  const [y, m, d] = key.split("-").map(Number)
  const dueKey = new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
  return new Date(`${dueKey}T23:59:00+08:00`)
}

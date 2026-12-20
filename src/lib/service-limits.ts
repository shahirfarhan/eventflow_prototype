/**
 * Order limits on a service: minimum/maximum order and how far ahead it must be booked.
 * Shared by the service form, the service cards, the booking form and the bookings API,
 * so the rules are the same everywhere.
 *
 * What "order" counts depends on the pricing model:
 *   PER_PAX  → guests  (uses the service's minGuests / maxGuests)
 *   PER_HOUR → hours   (from the booking's start and end time)
 *   PER_DAY  → days    (booking.quantity)
 *   FIXED    → units   (booking.quantity)
 *   CUSTOM   → no order limits (priced by quotation)
 */

export type OrderUnit = "guests" | "hours" | "days" | "units" | null

export type ServiceLimits = {
  pricingModel?: string | null
  minGuests?: number | null
  maxGuests?: number | null
  minOrder?: number | null
  maxOrder?: number | null
  leadTimeDays?: number | null
}

export const APP_TZ = "Asia/Kuala_Lumpur"

export function orderUnit(pricingModel?: string | null): OrderUnit {
  switch (pricingModel) {
    case "PER_PAX":
      return "guests"
    case "PER_HOUR":
      return "hours"
    case "PER_DAY":
      return "days"
    case "FIXED":
      return "units"
    default:
      return null
  }
}

/** The min/max that apply, whichever fields they're stored in */
export function orderRange(s: ServiceLimits): { min: number | null; max: number | null } {
  const pos = (v: number | null | undefined) => (v != null && v > 0 ? v : null)
  if (s.pricingModel === "PER_PAX") return { min: pos(s.minGuests), max: pos(s.maxGuests) }
  if (orderUnit(s.pricingModel) === null) return { min: null, max: null }
  return { min: pos(s.minOrder), max: pos(s.maxOrder) }
}

/* ---------- Guest capacity (services NOT charged per guest) ---------- */

/**
 * How many guests the vendor can handle, for services charged per hour / day / unit.
 * (Per-guest services use minGuests/maxGuests as their order limit instead.)
 */
export function guestCapacity(s: ServiceLimits): { min: number | null; max: number | null } {
  const pos = (v: number | null | undefined) => (v != null && v > 0 ? v : null)
  if (s.pricingModel === "PER_PAX") return { min: null, max: null }
  return { min: pos(s.minGuests), max: pos(s.maxGuests) }
}

/** "50–300 guests" · "Min 50 guests" · "Up to 300 guests" (null if no capacity set) */
export function guestCapacityLabel(s: ServiceLimits, lang: "en" | "ms" = "en"): string | null {
  const { min, max } = guestCapacity(s)
  if (min == null && max == null) return null
  const n = (v: number) => v.toLocaleString("en-MY")
  const word = lang === "ms" ? "tetamu" : "guests"
  if (min != null && max != null) return min === max ? `${n(min)} ${word}` : `${n(min)}–${n(max)} ${word}`
  if (min != null) return `Min ${n(min)} ${word}`
  return lang === "ms" ? `Sehingga ${n(max!)} ${word}` : `Up to ${n(max!)} ${word}`
}

/** Error message if the guest count is outside the vendor's capacity, else null */
export function checkGuestCapacity(
  s: ServiceLimits,
  guests: number | null | undefined,
  lang: "en" | "ms" = "en",
): string | null {
  const { min, max } = guestCapacity(s)
  if (guests == null || guests <= 0 || (min == null && max == null)) return null
  if ((min != null && guests < min) || (max != null && guests > max)) {
    const label = guestCapacityLabel(s, lang)
    return lang === "ms" ? `Vendor ini boleh melayan ${label}.` : `This vendor can serve ${label}.`
  }
  return null
}

/* ---------- Lead time ---------- */

export const LEAD_TIME_OPTIONS = [0, 1, 2, 3, 7, 14, 30, 60, 90] as const

/* ---------- Words (English / Malay) ---------- */

type Lang = "en" | "ms"

const UNIT_WORDS: Record<Lang, Record<Exclude<OrderUnit, null>, [string, string]>> = {
  en: { guests: ["guest", "guests"], hours: ["hour", "hours"], days: ["day", "days"], units: ["unit", "units"] },
  ms: { guests: ["tetamu", "tetamu"], hours: ["jam", "jam"], days: ["hari", "hari"], units: ["unit", "unit"] },
}

export function unitWord(unit: OrderUnit, n: number, lang: Lang = "en") {
  if (!unit) return ""
  const [one, many] = UNIT_WORDS[lang][unit]
  return n === 1 ? one : many
}

/** "50–300 guests" · "Min 3 hours" · "Up to 10 units" (null if no limits) */
export function orderRangeLabel(s: ServiceLimits, lang: Lang = "en"): string | null {
  const unit = orderUnit(s.pricingModel)
  const { min, max } = orderRange(s)
  if (!unit || (min == null && max == null)) return null
  const n = (v: number) => v.toLocaleString("en-MY")
  if (min != null && max != null) {
    return min === max ? `${n(min)} ${unitWord(unit, min, lang)}` : `${n(min)}–${n(max)} ${unitWord(unit, max, lang)}`
  }
  if (min != null) return lang === "ms" ? `Min ${n(min)} ${unitWord(unit, min, lang)}` : `Min ${n(min)} ${unitWord(unit, min, lang)}`
  return lang === "ms" ? `Sehingga ${n(max!)} ${unitWord(unit, max!, lang)}` : `Up to ${n(max!)} ${unitWord(unit, max!, lang)}`
}

/** "1 week", "3 days", "1 month" */
export function leadTimeText(days: number, lang: Lang = "en") {
  if (lang === "ms") {
    if (days % 30 === 0) return `${days / 30} bulan`
    if (days % 7 === 0) return `${days / 7} minggu`
    return `${days} hari`
  }
  if (days % 30 === 0) return days === 30 ? "1 month" : `${days / 30} months`
  if (days % 7 === 0) return days === 7 ? "1 week" : `${days / 7} weeks`
  return days === 1 ? "1 day" : `${days} days`
}

/** "Book 2 weeks ahead" (null if no lead time) */
export function leadTimeLabel(days: number | null | undefined, lang: Lang = "en"): string | null {
  if (!days || days <= 0) return null
  return lang === "ms" ? `Tempah ${leadTimeText(days, lang)} awal` : `Book ${leadTimeText(days, lang)} ahead`
}

/** Option text in the service form's dropdown */
export function leadTimeOptionLabel(days: number, lang: Lang = "en") {
  if (days === 0) return lang === "ms" ? "Tiada minimum" : "No minimum"
  return lang === "ms" ? `${leadTimeText(days, lang)} awal` : `${leadTimeText(days, lang)} ahead`
}

/* ---------- Dates ---------- */

/** "2027-04-29" for a date, in Malaysia time */
export function dateKey(d: Date) {
  return d.toLocaleDateString("en-CA", { timeZone: APP_TZ }) // en-CA gives YYYY-MM-DD
}

/** First date (YYYY-MM-DD, Malaysia time) a booking can be made for */
export function earliestDateKey(leadTimeDays: number | null | undefined, now = new Date()) {
  const days = leadTimeDays && leadTimeDays > 0 ? leadTimeDays : 0
  const [y, m, d] = dateKey(now).split("-").map(Number)
  const first = new Date(Date.UTC(y, m - 1, d + days))
  return first.toISOString().slice(0, 10)
}

/* ---------- Checking a booking ---------- */

function hoursBetween(start?: string | null, end?: string | null) {
  const re = /^([01]\d|2[0-3]):[0-5]\d$/
  if (!start || !end || !re.test(start) || !re.test(end)) return null
  const [sh, sm] = start.split(":").map(Number)
  const [eh, em] = end.split(":").map(Number)
  const mins = eh * 60 + em - (sh * 60 + sm)
  return mins > 0 ? mins / 60 : null
}

/**
 * Returns an error message if the booking breaks the service's limits, or null if it's fine.
 * date: "YYYY-MM-DD" (the day of the event)
 */
export function checkBookingLimits(
  s: ServiceLimits,
  b: {
    date?: string | null
    guests?: number | null
    startTime?: string | null
    endTime?: string | null
    quantity?: number | null
  },
  lang: Lang = "en",
): string | null {
  // How far ahead
  if (b.date && s.leadTimeDays && s.leadTimeDays > 0) {
    if (b.date.slice(0, 10) < earliestDateKey(s.leadTimeDays)) {
      return lang === "ms"
        ? `Vendor ini perlu ditempah sekurang-kurangnya ${leadTimeText(s.leadTimeDays, lang)} awal.`
        : `This vendor needs to be booked at least ${leadTimeText(s.leadTimeDays, lang)} ahead.`
    }
  }

  // How many guests the vendor can handle (hourly / daily / fixed services)
  const capacityError = checkGuestCapacity(s, b.guests, lang)
  if (capacityError) return capacityError

  // How much
  const unit = orderUnit(s.pricingModel)
  const { min, max } = orderRange(s)
  if (!unit || (min == null && max == null)) return null

  const amount =
    unit === "guests"
      ? b.guests ?? null
      : unit === "hours"
        ? hoursBetween(b.startTime, b.endTime)
        : b.quantity ?? null

  const range = orderRangeLabel(s, lang)
  if (amount == null) {
    // Hours need an end time; guests/quantity need a number
    if (min != null) {
      return lang === "ms" ? `Sila nyatakan jumlah anda (${range}).` : `Please add how much you need (${range}).`
    }
    return null
  }
  if ((min != null && amount < min) || (max != null && amount > max)) {
    const n = (v: number) => `${v.toLocaleString("en-MY")} ${unitWord(unit, v, lang)}`
    if (min != null && max != null) {
      return lang === "ms" ? `Vendor ini menerima ${range}.` : `This vendor takes ${range}.`
    }
    if (min != null) {
      return lang === "ms" ? `Tempahan minimum ialah ${n(min)}.` : `The minimum order is ${n(min)}.`
    }
    return lang === "ms" ? `Tempahan maksimum ialah ${n(max!)}.` : `The maximum order is ${n(max!)}.`
  }
  return null
}

/* ---------- Payment deadline (how long before the event the planner must pay) ---------- */

export const PAYMENT_DUE_OPTIONS = [0, 1, 3, 7, 14, 30, 60, 90] as const

/** Option text in the service form's dropdown */
export function paymentDueOptionLabel(days: number, lang: Lang = "en") {
  if (!days) return lang === "ms" ? "Tiada tarikh akhir" : "No deadline"
  return lang === "ms" ? `${leadTimeText(days, lang)} sebelum acara` : `${leadTimeText(days, lang)} before the event`
}

/**
 * The pay-by day ("YYYY-MM-DD") for an event day and a number of days before it.
 * If that day has already passed, it's today (pay as soon as the vendor accepts).
 */
export function paymentDueKey(eventDateKey: string, days: number | null | undefined, now = new Date()) {
  if (!days || days <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(eventDateKey)) return null
  const [y, m, d] = eventDateKey.split("-").map(Number)
  const due = new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10)
  const today = dateKey(now)
  return due < today ? today : due
}

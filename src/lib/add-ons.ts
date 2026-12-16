/**
 * Add-ons: optional extras on a service (e.g. "Drone footage +RM 350").
 * Stored as JSON on Service.addOns; the ones a planner picks are copied onto Booking.addOns,
 * so later price changes by the vendor don't change existing bookings.
 */

export type AddOn = { id: string; name: string; price: number }

export const MAX_ADD_ONS = 20

/** Reads whatever is stored (JSON from the database) into a clean list */
export function parseAddOns(value: unknown): AddOn[] {
  if (!Array.isArray(value)) return []
  const out: AddOn[] = []
  for (const item of value) {
    if (!item || typeof item !== "object") continue
    const { id, name, price } = item as Record<string, unknown>
    const n = typeof name === "string" ? name.trim() : ""
    const p = Number(price)
    if (!n || !Number.isFinite(p) || p < 0) continue
    out.push({ id: typeof id === "string" && id ? id : n, name: n.slice(0, 80), price: Math.round(p * 100) / 100 })
  }
  return out.slice(0, MAX_ADD_ONS)
}

/** For saving a service: cleans the vendor's list and gives every add-on an id */
export function cleanAddOnsForSave(value: unknown): AddOn[] | { error: string } {
  if (value == null) return []
  if (!Array.isArray(value)) return { error: "Add-ons must be a list" }
  if (value.length > MAX_ADD_ONS) return { error: `You can add up to ${MAX_ADD_ONS} add-ons` }
  const seen = new Set<string>()
  const out: AddOn[] = []
  for (const item of value as Array<Record<string, unknown>>) {
    const name = typeof item?.name === "string" ? item.name.trim() : ""
    const price = Number(item?.price)
    if (!name && (item?.price === "" || item?.price == null)) continue // empty row
    if (!name) return { error: "Every add-on needs a name" }
    if (name.length > 80) return { error: "Add-on names must be 80 characters or fewer" }
    if (!Number.isFinite(price) || price < 0 || price > 10_000_000) {
      return { error: `Enter a valid price for "${name}"` }
    }
    const key = name.toLowerCase()
    if (seen.has(key)) return { error: `"${name}" is listed twice` }
    seen.add(key)
    const id = typeof item?.id === "string" && item.id ? item.id.slice(0, 40) : newAddOnId()
    out.push({ id, name, price: Math.round(price * 100) / 100 })
  }
  return out
}

export function newAddOnId() {
  return `ao_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

export const addOnsTotal = (list: AddOn[]) => list.reduce((sum, a) => sum + a.price, 0)

/**
 * Keeps every unread-message badge (bottom tab bar, inbox, navbar icon) in sync.
 *
 * - notifyUnreadChanged(5)  → "the total is now 5", badges update instantly
 * - notifyUnreadChanged()   → "something changed", badges re-check the server
 */
export const UNREAD_EVENT = "gaffers:unread-changed"

/** Last known total, so several badges on one page share a single request */
let cached: { at: number; value: number | null } | null = null
let inFlight: Promise<number | null> | null = null
const CACHE_MS = 10_000

export function notifyUnreadChanged(total?: number) {
  if (typeof window === "undefined") return
  // A known total is as good as a fresh check; "something changed" means re-check
  cached = typeof total === "number" ? { at: Date.now(), value: total } : null
  window.dispatchEvent(new CustomEvent<number | undefined>(UNREAD_EVENT, { detail: total }))
}

/**
 * Total unread messages, using the same numbers the Inbox shows.
 * Badges that ask at the same moment share one request, and a result
 * from the last 10 seconds is reused. Skips the request while offline.
 */
export async function fetchUnreadTotal({ fresh = false }: { fresh?: boolean } = {}): Promise<number | null> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return cached?.value ?? null
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value
  if (inFlight) return inFlight

  inFlight = (async () => {
    try {
      const res = await fetch("/api/messages", { cache: "no-store" })
      if (!res.ok) return null
      const json = await res.json()
      if (!Array.isArray(json)) return null
      const total = json.reduce(
        (sum: number, t: { unreadCount?: number }) => sum + (t.unreadCount || 0),
        0,
      )
      cached = { at: Date.now(), value: total }
      return total
    } catch {
      return null
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

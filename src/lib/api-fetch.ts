/**
 * fetch() for buttons and forms, made safe for weak connections.
 *
 *   const data = await apiFetch(`/api/bookings/${id}/cancel`, { method: "POST", json: { reason } })
 *
 * - Gives up after 15 seconds instead of hanging forever
 * - Sends `json` as a JSON body (sets the header for you)
 * - Returns the parsed JSON (or null for empty replies)
 * - Throws an ApiError with a friendly message you can show straight in a toast:
 *     offline / timed out / dropped  → "Connection problem. Check your internet and try again."
 *     Cloudflare / server error page → "Gaffers is having trouble right now. Please try again in a moment."
 *     your API's own { error: "…" }  → that message, unchanged
 * - GET requests are retried once automatically (safe: they don't change anything).
 *   POST / PUT / DELETE are never retried, so an action can't run twice.
 *
 * In a catch block:  toast.error(errorMessage(e))
 */

export class ApiError extends Error {
  status: number
  /** true when it failed because of the connection, not the server */
  network: boolean
  data: unknown
  constructor(message: string, opts: { status?: number; network?: boolean; data?: unknown } = {}) {
    super(message)
    this.name = "ApiError"
    this.status = opts.status ?? 0
    this.network = opts.network ?? false
    this.data = opts.data
  }
}

type Lang = "en" | "ms"

const TEXT: Record<Lang, { offline: string; connection: string; server: string; unknown: string }> = {
  en: {
    offline: "You're offline. Check your internet and try again.",
    connection: "Connection problem. Check your internet and try again.",
    server: "Gaffers is having trouble right now. Please try again in a moment.",
    unknown: "Something went wrong. Please try again.",
  },
  ms: {
    offline: "Anda di luar talian. Semak sambungan internet anda dan cuba lagi.",
    connection: "Masalah sambungan. Semak internet anda dan cuba lagi.",
    server: "Gaffers sedang menghadapi masalah. Sila cuba lagi sebentar lagi.",
    unknown: "Ada masalah berlaku. Sila cuba lagi.",
  },
}

/** Page language from <html lang="…">, so messages match the site */
function lang(): Lang {
  if (typeof document === "undefined") return "en"
  return document.documentElement.lang?.toLowerCase().startsWith("ms") ? "ms" : "en"
}

export type ApiFetchOptions = Omit<RequestInit, "body"> & {
  /** Sent as JSON */
  json?: unknown
  /** Any other body (e.g. FormData for uploads) */
  body?: BodyInit | null
  /** Milliseconds before giving up (default 15s; uploads may want longer) */
  timeoutMs?: number
}

export async function apiFetch<T = any>(url: string, options: ApiFetchOptions = {}): Promise<T> {
  const { json, timeoutMs = 15000, headers, ...rest } = options
  const method = (rest.method ?? "GET").toUpperCase()
  const t = TEXT[lang()]

  const attempt = async (): Promise<T> => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new ApiError(t.offline, { network: true })
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    // Respect a signal passed in by the caller too
    rest.signal?.addEventListener("abort", () => controller.abort())

    let res: Response
    try {
      res = await fetch(url, {
        ...rest,
        method,
        headers: json !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
        body: json !== undefined ? JSON.stringify(json) : rest.body,
        signal: controller.signal,
      })
    } catch {
      // Offline, timed out, or the connection dropped mid-request
      throw new ApiError(t.connection, { network: true })
    } finally {
      clearTimeout(timer)
    }

    const text = await res.text().catch(() => "")
    let data: any = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null // not JSON, e.g. a Cloudflare error page
    }

    if (!res.ok) {
      const own = data && typeof data.error === "string" ? data.error : null
      const message = own ?? (res.status >= 500 || data === null ? t.server : t.unknown)
      throw new ApiError(message, { status: res.status, data })
    }
    return data as T
  }

  try {
    return await attempt()
  } catch (e) {
    // Retry reads once after a short pause (never actions, so nothing runs twice)
    const retryable = method === "GET" && e instanceof ApiError && (e.network || e.status >= 500)
    if (!retryable) throw e
    await new Promise((r) => setTimeout(r, 1200))
    return attempt()
  }
}

/** A message that's always safe to show the user */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message
  if (typeof navigator !== "undefined" && navigator.onLine === false) return TEXT[lang()].offline
  if (e instanceof Error && e.message && e.message !== "Failed to fetch" && e.message !== "Load failed") {
    return e.message
  }
  return TEXT[lang()].connection
}

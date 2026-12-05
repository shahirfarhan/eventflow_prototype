import { after } from "next/server"

/**
 * Emails the Gaffers team when something happens on the site
 * (sign-ups, bookings, events, services, messages).
 *
 * Sends through Resend's web API, which works on Cloudflare Workers (Nodemailer doesn't).
 * Needs RESEND_API_KEY. Optional: ADMIN_NOTIFY_EMAIL, ADMIN_NOTIFY_FROM, NEXT_PUBLIC_SITE_URL.
 *
 * It never slows down or breaks the user's request: the email is sent after the
 * response, and any failure is only logged.
 */

const ADMIN_EMAIL = process.env.ADMIN_NOTIFY_EMAIL || "gaffers.app@gmail.com"
// "onboarding@resend.dev" works without a domain, but only to the email you signed up to Resend with.
// After verifying gaffersapp.com in Resend, set ADMIN_NOTIFY_FROM="Gaffers <alerts@gaffersapp.com>".
const FROM = process.env.ADMIN_NOTIFY_FROM || "Gaffers <onboarding@resend.dev>"
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://gaffersapp.com").replace(/\/$/, "")

export type AdminNotice = {
  /** Shown in the inbox, e.g. "New vendor sign-up: Capture The Moment" */
  subject: string
  /** Label/value rows in the email body. Empty values are skipped. */
  fields?: Array<[label: string, value: string | number | null | undefined]>
  /** Site path to open, e.g. "/dashboard/admin" */
  link?: string
}

/** Fire-and-forget: call it after the thing is saved. */
export function notifyAdmin(notice: AdminNotice) {
  try {
    // Runs once the response has been sent (Cloudflare keeps the worker alive for it)
    after(() => sendAdminEmail(notice))
  } catch {
    // Outside a request (e.g. a script): just send it
    void sendAdminEmail(notice)
  }
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

async function sendAdminEmail({ subject, fields = [], link }: AdminNotice) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.warn(`[admin-notify] RESEND_API_KEY not set, skipped: ${subject}`)
    return
  }

  const rows = fields.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
  const url = link ? `${SITE_URL}${link.startsWith("/") ? link : `/${link}`}` : null
  const time = new Date().toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })

  const html = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;color:#1c1917">
  <h2 style="margin:0 0 4px;font-size:18px">${escape(subject)}</h2>
  <p style="margin:0 0 16px;font-size:13px;color:#6b645c">${escape(time)}</p>
  <table style="border-collapse:collapse;width:100%;font-size:14px">
    ${rows
      .map(
        ([label, value]) => `<tr>
      <td style="padding:8px 12px 8px 0;border-top:1px solid #ece7df;color:#6b645c;vertical-align:top;white-space:nowrap">${escape(label)}</td>
      <td style="padding:8px 0;border-top:1px solid #ece7df;white-space:pre-wrap">${escape(String(value))}</td>
    </tr>`
      )
      .join("")}
  </table>
  ${url ? `<p style="margin:20px 0 0"><a href="${escape(url)}" style="color:#c8412c;font-weight:bold">Open in Gaffers</a></p>` : ""}
</div>`

  const text = [subject, time, "", ...rows.map(([l, v]) => `${l}: ${v}`), url ? `\n${url}` : ""].join("\n")

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to: [ADMIN_EMAIL],
        subject: `[Gaffers] ${subject}`,
        html,
        text,
      }),
    })
    if (!res.ok) {
      console.error(`[admin-notify] Resend ${res.status}: ${await res.text().catch(() => "")}`)
    }
  } catch (err) {
    console.error("[admin-notify] Failed to send", err)
  }
}

/** Shortens long text (e.g. message previews) for the email. */
export function preview(text: string | null | undefined, max = 200) {
  const t = (text ?? "").trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

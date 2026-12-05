"use client"

import { useEffect, useState } from "react"
import { Loader2, Star, X } from "lucide-react"
import { toast } from "sonner"
import type { Dictionary } from "@/lib/i18n"

type T = Dictionary["bookingsList"]

/** Row of 5 stars. Read-only when onChange is missing. */
export function Stars({
  value,
  onChange,
  size = 20,
}: {
  value: number
  onChange?: (v: number) => void
  size?: number
}) {
  const [hover, setHover] = useState(0)
  const shown = hover || value
  return (
    <div style={{ display: "flex", gap: onChange ? 6 : 2 }} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = (
          <Star
            style={{ width: size, height: size }}
            className={n <= shown ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}
          />
        )
        return onChange ? (
          <button
            key={n}
            type="button"
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onClick={() => onChange(n)}
            onMouseEnter={() => setHover(n)}
            style={{ padding: 2, background: "none", border: "none", cursor: "pointer" }}
          >
            {star}
          </button>
        ) : (
          <span key={n}>{star}</span>
        )
      })}
    </div>
  )
}

/** Popup asking the planner to rate the vendor after a booking is completed */
export function ReviewDialog({
  open,
  bookingId,
  vendorName,
  initial,
  t,
  onClose,
  onDone,
}: {
  open: boolean
  bookingId: string
  vendorName: string
  initial?: { rating: number; comment: string | null } | null
  t: T
  onClose: () => void
  onDone: (review: { rating: number; comment: string | null }) => void
}) {
  const [rating, setRating] = useState(initial?.rating ?? 0)
  const [comment, setComment] = useState(initial?.comment ?? "")
  const [saving, setSaving] = useState(false)

  // Reset when opened for another booking
  useEffect(() => {
    if (open) {
      setRating(initial?.rating ?? 0)
      setComment(initial?.comment ?? "")
    }
  }, [open, bookingId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !saving && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, saving, onClose])

  if (!open) return null

  const submit = async () => {
    if (rating < 1) {
      toast.error(t.ratingRequired)
      return
    }
    setSaving(true)
    try {
      const res = await fetch(`/api/bookings/${bookingId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || t.somethingWrong)
      toast.success(t.reviewThanks)
      onDone({ rating, comment: comment.trim() || null })
    } catch (e: any) {
      toast.error(e?.message || t.somethingWrong)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-title"
      onClick={() => !saving && onClose()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        background: "rgba(0,0,0,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-card text-foreground shadow-xl"
        style={{ width: "100%", maxWidth: 440, borderRadius: 20, padding: 24, position: "relative" }}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label={t.maybeLater}
          className="text-muted-foreground hover:text-foreground"
          style={{ position: "absolute", top: 14, right: 14, background: "none", border: "none", cursor: "pointer" }}
        >
          <X style={{ width: 20, height: 20 }} />
        </button>

        <h2 id="review-title" className="text-xl font-bold tracking-tight" style={{ paddingRight: 28 }}>
          {t.reviewPromptTitle(vendorName)}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t.reviewPromptDesc}</p>

        <div style={{ marginTop: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <Stars value={rating} onChange={setRating} size={34} />
          <span className="text-sm font-medium text-muted-foreground" style={{ minHeight: 20 }}>
            {rating > 0 ? t.ratingWords[rating - 1] : ""}
          </span>
        </div>

        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={1000}
          rows={4}
          placeholder={t.reviewPlaceholder}
          className="border border-input bg-transparent text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          style={{ marginTop: 14, width: "100%", borderRadius: 12, padding: "10px 12px", resize: "vertical", boxSizing: "border-box" }}
        />

        <div style={{ marginTop: 16, display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg px-4 text-sm font-semibold text-muted-foreground hover:bg-accent hover:text-foreground"
            style={{ height: 42, background: "none", border: "none", cursor: "pointer" }}
          >
            {t.maybeLater}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            style={{ height: 42, border: "none", cursor: "pointer" }}
          >
            {saving && <Loader2 className="animate-spin" style={{ width: 16, height: 16 }} />}
            {t.submitReview}
          </button>
        </div>
      </div>
    </div>
  )
}

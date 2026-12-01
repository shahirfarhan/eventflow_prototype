"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import Link from "next/link"
import { toast } from "sonner"
import { ChevronLeft, ChevronRight, Eye, ImagePlus, Loader2, Lock, X } from "lucide-react"
import { Button } from "@/components/ui/button"

/** Pages that are never locked (they have their own photo uploader) */
const ALLOWED = ["/dashboard/profile"]
const MAX_PHOTOS = 8
const MAX_FILE_MB = 5

async function uploadImage(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file")
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    throw new Error(`Images must be smaller than ${MAX_FILE_MB} MB`)
  }
  const form = new FormData()
  form.append("file", file)
  const res = await fetch("/api/upload", { method: "POST", body: form })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(text || "Failed to upload image")
  }
  const json = await res.json()
  if (!json?.url) throw new Error("Upload succeeded but no URL returned")
  return json.url as string
}

const tileButton: React.CSSProperties = {
  width: 28,
  height: 28,
  borderRadius: 9999,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "rgba(0,0,0,0.6)",
  color: "white",
  border: "none",
  cursor: "pointer",
  padding: 0,
}

/**
 * Vendors with fewer than `min` photos see their dashboard greyed out (but visible)
 * with a popup to upload photos right there. "Preview dashboard first" hides the
 * popup so they can scroll around; the page stays unclickable until they save.
 */
export function VendorPhotoGate({
  photos: savedPhotos,
  min = 3,
  children,
}: {
  /** The vendor's current photos (main photo first) */
  photos: string[]
  min?: number
  children: React.ReactNode
}) {
  const pathname = usePathname() ?? ""
  const router = useRouter()

  const locked = savedPhotos.length < min
  const onAllowedPage = ALLOWED.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  const gateActive = locked && !onAllowedPage

  const [photos, setPhotos] = useState<string[]>(savedPhotos)
  const [uploading, setUploading] = useState(0)
  const [saving, setSaving] = useState(false)
  const [minimised, setMinimised] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // Keep in sync if the saved photos change (e.g. after router.refresh())
  useEffect(() => {
    setPhotos(savedPhotos)
  }, [savedPhotos.join("|")]) // eslint-disable-line react-hooks/exhaustive-deps

  // Stop the page scrolling behind the open popup
  useEffect(() => {
    if (!gateActive || minimised) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prev
    }
  }, [gateActive, minimised])

  if (!gateActive) return <>{children}</>

  const count = photos.length
  const enough = count >= min
  const busy = saving || uploading > 0

  async function onFilesChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const files: File[] = Array.from(e.target.files ?? [])
    e.target.value = ""
    if (files.length === 0) return
    setError(null)

    const room = MAX_PHOTOS - photos.length - uploading
    if (room <= 0) {
      toast.error(`You can add up to ${MAX_PHOTOS} photos`)
      return
    }
    const batch = files.slice(0, room)
    if (files.length > room) toast.message(`Only the first ${room} photo(s) were added`)

    setUploading((n) => n + batch.length)
    for (const file of batch) {
      try {
        const url = await uploadImage(file)
        setPhotos((cur) =>
          cur.length >= MAX_PHOTOS || cur.includes(url) ? cur : [...cur, url]
        )
      } catch (err) {
        toast.error(`${file.name}: ${(err as Error).message}`)
      } finally {
        setUploading((n) => n - 1)
      }
    }
  }

  const removePhoto = (i: number) => setPhotos((cur) => cur.filter((_, idx) => idx !== i))
  const movePhoto = (i: number, dir: -1 | 1) =>
    setPhotos((cur) => {
      const t = i + dir
      if (t < 0 || t >= cur.length) return cur
      const next = [...cur]
      ;[next[i], next[t]] = [next[t], next[i]]
      return next
    })

  async function save() {
    if (!enough) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch("/api/vendor/profile/photos", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photos }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (json?.code === "NO_PROFILE") {
          router.push("/dashboard/profile")
          return
        }
        throw new Error(json?.error || "Could not save your photos")
      }
      toast.success("Photos saved. Welcome to your dashboard!")
      router.refresh() // the layout re-counts the photos and unlocks the page
    } catch (err) {
      setError((err as Error).message)
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ position: "relative" }}>
      {/* The real dashboard, visible but greyed out and unclickable */}
      <div
        inert
        aria-hidden="true"
        style={{
          filter: "grayscale(1)",
          opacity: 0.45,
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        {children}
      </div>

      {minimised ? (
        /* Floating bar while previewing */
        <div
          style={{
            position: "fixed",
            left: "50%",
            bottom: 24,
            transform: "translateX(-50%)",
            zIndex: 60,
            width: "min(560px, calc(100vw - 1.5rem))",
          }}
        >
          <div
            className="border border-border bg-background shadow-xl"
            style={{
              borderRadius: 18,
              padding: "12px 14px",
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <span
              className="bg-muted text-foreground"
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Lock style={{ width: 16, height: 16 }} />
            </span>
            <p className="text-sm" style={{ margin: 0, flex: 1, minWidth: 0 }}>
              <span className="font-semibold">Dashboard preview.</span> Add {Math.max(min - count, 0)}{" "}
              more photo{min - count === 1 ? "" : "s"} to unlock it.
            </p>
            <Button type="button" onClick={() => setMinimised(false)} style={{ flexShrink: 0 }}>
              Add photos
            </Button>
          </div>
        </div>
      ) : (
        /* The popup */
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="photo-gate-title"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            background: "rgba(28,25,23,0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 12,
          }}
        >
          <div
            className="bg-background shadow-2xl"
            style={{
              width: "min(560px, calc(100vw - 1.5rem))",
              maxHeight: "90vh",
              overflowY: "auto",
              borderRadius: 24,
              padding: 24,
              display: "grid",
              gap: 18,
            }}
          >
            <div>
              <p
                className="text-xs font-semibold uppercase text-muted-foreground"
                style={{ margin: 0, letterSpacing: "0.06em" }}
              >
                One last step
              </p>
              <h2
                id="photo-gate-title"
                className="text-2xl font-bold tracking-tight"
                style={{ margin: "4px 0 0" }}
              >
                Add {min} photos to unlock your dashboard
              </h2>
              <p className="text-sm text-muted-foreground" style={{ margin: "6px 0 0", lineHeight: 1.5 }}>
                Planners book vendors they can see. Your photos appear at the top of your public page,
                and the first one shows on your vendor card.
              </p>
            </div>

            {/* Progress */}
            <div>
              <div style={{ display: "flex", gap: 6 }} aria-hidden="true">
                {Array.from({ length: min }).map((_, i) => (
                  <div
                    key={i}
                    className={i < count ? "bg-primary" : "bg-muted"}
                    style={{ flex: 1, height: 6, borderRadius: 3 }}
                  />
                ))}
              </div>
              <p
                className={enough ? "text-sm font-medium text-emerald-700" : "text-sm text-muted-foreground"}
                style={{ margin: "8px 0 0" }}
              >
                {enough
                  ? `${count} photos added. You're ready to go!`
                  : `${count} of ${min} photos added`}
              </p>
            </div>

            {/* Photo grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))",
                gap: 10,
              }}
            >
              {photos.map((url, i) => (
                <div
                  key={url}
                  className={i === 0 ? "border-2 border-primary" : "border border-border"}
                  style={{ position: "relative", aspectRatio: "1 / 1", borderRadius: 12, overflow: "hidden" }}
                >
                  <img
                    src={url}
                    alt={`Photo ${i + 1}`}
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                  <span
                    className={i === 0 ? "bg-primary text-primary-foreground" : ""}
                    style={{
                      position: "absolute",
                      top: 6,
                      left: 6,
                      padding: "2px 8px",
                      borderRadius: 9999,
                      fontSize: 11,
                      fontWeight: 600,
                      ...(i === 0 ? {} : { background: "rgba(0,0,0,0.6)", color: "white" }),
                    }}
                  >
                    {i === 0 ? "Main" : i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    aria-label={`Remove photo ${i + 1}`}
                    style={{ ...tileButton, position: "absolute", top: 6, right: 6 }}
                  >
                    <X style={{ width: 14, height: 14 }} />
                  </button>
                  <div
                    style={{
                      position: "absolute",
                      left: 6,
                      right: 6,
                      bottom: 6,
                      display: "flex",
                      justifyContent: "space-between",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => movePhoto(i, -1)}
                      disabled={i === 0}
                      aria-label="Move left"
                      style={{ ...tileButton, opacity: i === 0 ? 0.35 : 1 }}
                    >
                      <ChevronLeft style={{ width: 16, height: 16 }} />
                    </button>
                    <button
                      type="button"
                      onClick={() => movePhoto(i, 1)}
                      disabled={i === photos.length - 1}
                      aria-label="Move right"
                      style={{ ...tileButton, opacity: i === photos.length - 1 ? 0.35 : 1 }}
                    >
                      <ChevronRight style={{ width: 16, height: 16 }} />
                    </button>
                  </div>
                </div>
              ))}

              {Array.from({ length: uploading }).map((_, i) => (
                <div
                  key={`up-${i}`}
                  className="border border-border bg-muted/40"
                  style={{
                    aspectRatio: "1 / 1",
                    borderRadius: 12,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Loader2 className="animate-spin text-muted-foreground" style={{ width: 20, height: 20 }} />
                </div>
              ))}

              {photos.length + uploading < MAX_PHOTOS && (
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="border border-dashed border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  style={{
                    aspectRatio: "1 / 1",
                    borderRadius: 12,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    fontSize: 13,
                    background: "transparent",
                    cursor: "pointer",
                  }}
                >
                  <ImagePlus style={{ width: 22, height: 22 }} />
                  {photos.length === 0 ? "Add photos" : "Add more"}
                </button>
              )}
            </div>

            {/* Visually hidden (not display:none) so every browser opens the picker */}
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              tabIndex={-1}
              onChange={onFilesChosen}
            />

            <p className="text-xs text-muted-foreground" style={{ margin: 0 }}>
              JPG or PNG, up to {MAX_FILE_MB} MB each. You can add up to {MAX_PHOTOS} and change them later in
              Profile.
            </p>

            {error && (
              <p className="text-sm text-red-600" style={{ margin: 0 }}>
                {error}
              </p>
            )}

            {/* Actions */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between", alignItems: "center" }}>
              <button
                type="button"
                onClick={() => setMinimised(true)}
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  minHeight: 44,
                  padding: "0 4px",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                <Eye style={{ width: 16, height: 16 }} />
                Preview dashboard first
              </button>
              <Button type="button" onClick={save} disabled={!enough || busy} style={{ minHeight: 44 }}>
                {saving && <Loader2 className="animate-spin" style={{ width: 16, height: 16, marginRight: 8 }} />}
                {saving
                  ? "Saving..."
                  : uploading > 0
                    ? "Uploading..."
                    : enough
                      ? "Save & unlock dashboard"
                      : `Add ${min - count} more`}
              </Button>
            </div>

            <p className="text-xs text-muted-foreground" style={{ margin: 0, textAlign: "center" }}>
              Prefer the full editor?{" "}
              <Link href="/dashboard/profile" className="font-medium underline underline-offset-4">
                Go to Profile settings
              </Link>
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

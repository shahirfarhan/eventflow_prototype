"use client"

import { useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { apiFetch, errorMessage } from "@/lib/api-fetch"
import { useOnce } from "@/lib/use-once"
import {
  ImagePlus,
  Loader2,
  X,
  MailWarning,
  ChevronLeft,
  ChevronRight,
  Star,
  QrCode,
  RefreshCw,
  Trash2,
  ChevronDown,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SOCIAL_PLATFORMS, type SocialKey } from "@/lib/social-links"
import { SocialIcon } from "@/components/social-links"
import { BUSINESS_TYPES } from "@/lib/business-types"
import { MALAYSIAN_STATES, normalizeState } from "@/lib/malaysia-states"

const MAX_PHOTOS = 8
const MIN_PHOTOS = 3
const MAX_FILE_MB = 5

type FormValues = {
  businessName: string
  category: string
  location: string
  description: string
  occasions: string
  phoneNumber: string
  website: string
  email: string
  /** First photo = main photo (also used on vendor cards). Max 8. */
  photos: string[]
  /** One payment QR image (DuitNow / bank QR). Empty string = none. */
  paymentQrUrl: string
  socials: Record<SocialKey, string>
}

async function uploadImage(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file")
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    throw new Error(`Images must be smaller than ${MAX_FILE_MB} MB`)
  }
  const form = new FormData()
  form.append("file", file)
  const json = await apiFetch("/api/upload", { method: "POST", body: form, timeoutMs: 60000 })
  if (!json?.url) throw new Error("Upload succeeded but no URL returned")
  return json.url as string
}

// Two columns when there's room, one on phones (no breakpoint classes, so old Safari is fine)
const twoCol: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
  gap: 16,
}
const field: React.CSSProperties = { display: "grid", gap: 8 }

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

/** Compare forms by their content only (field order doesn't matter, empty = missing). */
function snapshot(v: FormValues) {
  return JSON.stringify({
    businessName: v.businessName ?? "",
    category: v.category ?? "",
    location: v.location ?? "",
    description: v.description ?? "",
    occasions: v.occasions ?? "",
    phoneNumber: v.phoneNumber ?? "",
    website: v.website ?? "",
    email: (v.email ?? "").trim().toLowerCase(),
    photos: v.photos ?? [],
    paymentQrUrl: v.paymentQrUrl ?? "",
    socials: SOCIAL_PLATFORMS.map((p) => v.socials?.[p.key] ?? ""),
  })
}

export default function VendorProfileForm({
  initial,
}: {
  initial: FormValues
  /** No longer used: the category list now comes from BUSINESS_TYPES (same as sign-up) */
  categories?: string[]
}) {
  const router = useRouter()
  const [values, setValues] = useState<FormValues>(initial)
  // What's currently saved; updated after every successful save
  const [saved, setSaved] = useState<FormValues>(initial)
  const [savedEmail, setSavedEmail] = useState(initial.email)
  const [currentPassword, setCurrentPassword] = useState("")
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [emailNotice, setEmailNotice] = useState<string | null>(null)

  const photoInput = useRef<HTMLInputElement>(null)
  const qrInput = useRef<HTMLInputElement>(null)
  const [qrUploading, setQrUploading] = useState(false)
  const once = useOnce()

  const emailChanged =
    values.email.trim().toLowerCase() !== savedEmail.trim().toLowerCase()
  const dirty = useMemo(
    () => snapshot(values) !== snapshot(saved),
    [values, saved]
  )
  const busy = saving || uploading > 0 || qrUploading

  // Same options as the register form. A vendor whose saved category isn't on
  // the list (e.g. from before) still sees it, so it isn't lost by accident.
  const categoryOptions: string[] = [...BUSINESS_TYPES]
  if (saved.category && !categoryOptions.includes(saved.category)) {
    categoryOptions.push(saved.category)
  }

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }))

  const setSocial = (key: SocialKey, value: string) =>
    setValues((v) => ({ ...v, socials: { ...v.socials, [key]: value } }))

  async function onPhotosChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const files: File[] = Array.from(e.target.files ?? [])
    e.target.value = ""
    if (files.length === 0) return

    const room = MAX_PHOTOS - values.photos.length - uploading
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
        setValues((v) =>
          v.photos.length >= MAX_PHOTOS || v.photos.includes(url)
            ? v
            : { ...v, photos: [...v.photos, url] }
        )
      } catch (err) {
        toast.error(`${file.name}: ${errorMessage(err)}`)
      } finally {
        setUploading((n) => n - 1)
      }
    }
  }

  /** Only one QR: a new upload replaces the old one. */
  async function onQrChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    setQrUploading(true)
    try {
      const url = await uploadImage(file)
      set("paymentQrUrl", url)
      toast.success("QR uploaded. Save changes to keep it.")
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setQrUploading(false)
    }
  }

  function removePhoto(index: number) {
    setValues((v) => ({ ...v, photos: v.photos.filter((_, i) => i !== index) }))
  }

  /** Move a photo one place left (-1) or right (+1). */
  function movePhoto(index: number, dir: -1 | 1) {
    setValues((v) => {
      const target = index + dir
      if (target < 0 || target >= v.photos.length) return v
      const photos = [...v.photos]
      ;[photos[index], photos[target]] = [photos[target], photos[index]]
      return { ...v, photos }
    })
  }

  function makeMain(index: number) {
    setValues((v) => {
      const photos = [...v.photos]
      const [picked] = photos.splice(index, 1)
      return { ...v, photos: [picked, ...photos] }
    })
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (values.photos.length < MIN_PHOTOS) {
      const msg = `Please add at least ${MIN_PHOTOS} photos (you have ${values.photos.length}).`
      setError(msg)
      toast.error(msg)
      document.getElementById("photos")?.scrollIntoView({ behavior: "smooth", block: "start" })
      return
    }

    if (emailChanged && !currentPassword) {
      setError("Enter your current password to change your email")
      return
    }

    await once(async () => {
    setSaving(true)
    try {
      const json = await apiFetch("/api/vendor/profile", {
        method: "PATCH",
        json: {
          ...values,
          photos: undefined,
          paymentQrUrl: values.paymentQrUrl || null,
          // The API keeps the main photo in imageUrl and the rest in galleryImages
          imageUrl: values.photos[0] ?? null,
          galleryImages: values.photos.slice(1),
          currentPassword: emailChanged ? currentPassword : undefined,
        },
      })

      // Show the cleaned-up links the server saved (e.g. "@shop" → full link)
      const p = json.profile
      const next: FormValues = {
        businessName: p.businessName,
        category: p.category,
        location: p.location,
        description: p.description ?? "",
        occasions: p.occasions ?? "",
        phoneNumber: p.phoneNumber ?? "",
        email: json.emailChanged ? values.email.trim().toLowerCase() : savedEmail,
        photos: [p.imageUrl, ...(p.galleryImages ?? [])].filter(Boolean),
        paymentQrUrl: p.paymentQrUrl ?? "",
        website: p.website ?? "",
        socials: Object.fromEntries(
          SOCIAL_PLATFORMS.map((s) => [s.key, p[s.key] ?? ""])
        ) as Record<SocialKey, string>,
      }
      setValues(next)
      setSaved(next)
      setCurrentPassword("")

      if (json.emailChanged) {
        setSavedEmail(next.email)
        setEmailNotice(
          json.emailSent
            ? `We sent a verification link to ${values.email}. You'll need to verify it before your next sign-in.`
            : `Your email was changed, but we couldn't send the verification link. Use "Resend" on the login page before signing in again.`
        )
      }

      toast.success("Profile saved")
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
    })
  }

  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: 24 }}>
      {/* ================= PHOTOS ================= */}
      <Card id="photos" style={{ scrollMarginTop: 96 }}>
        <CardHeader>
          <CardTitle>Photos</CardTitle>
          <CardDescription>
            Add {MIN_PHOTOS} to {MAX_PHOTOS} photos ({MIN_PHOTOS} required). They appear at the
            top of your public page, and the first one is your main photo (also shown on vendor
            cards). Use the arrows to change the order.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "flex-end",
              marginBottom: 12,
            }}
          >
            <span
              className={
                values.photos.length < MIN_PHOTOS
                  ? "text-xs font-semibold text-red-600"
                  : "text-xs text-muted-foreground"
              }
            >
              {values.photos.length < MIN_PHOTOS
                ? `${values.photos.length}/${MAX_PHOTOS} · at least ${MIN_PHOTOS} needed`
                : `${values.photos.length}/${MAX_PHOTOS}`}
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
              gap: 12,
            }}
          >
            {values.photos.map((url, i) => (
              <div
                key={url}
                className={i === 0 ? "border-2 border-primary" : "border border-border"}
                style={{
                  position: "relative",
                  aspectRatio: "1 / 1",
                  borderRadius: 12,
                  overflow: "hidden",
                }}
              >
                <img
                  src={url}
                  alt={`Photo ${i + 1}`}
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />

                {/* Main badge / photo number */}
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
                  aria-label="Remove photo"
                  style={{ ...tileButton, position: "absolute", top: 6, right: 6 }}
                >
                  <X style={{ width: 14, height: 14 }} />
                </button>

                {/* Bottom controls: move left / make main / move right */}
                <div
                  style={{
                    position: "absolute",
                    left: 6,
                    right: 6,
                    bottom: 6,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 4,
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

                  {i !== 0 && (
                    <button
                      type="button"
                      onClick={() => makeMain(i)}
                      style={{
                        ...tileButton,
                        width: "auto",
                        padding: "0 8px",
                        fontSize: 11,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <Star style={{ width: 12, height: 12, marginRight: 4 }} />
                      Main
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => movePhoto(i, 1)}
                    disabled={i === values.photos.length - 1}
                    aria-label="Move right"
                    style={{
                      ...tileButton,
                      opacity: i === values.photos.length - 1 ? 0.35 : 1,
                    }}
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
                <Loader2
                  className="animate-spin text-muted-foreground"
                  style={{ width: 20, height: 20 }}
                />
              </div>
            ))}

            {values.photos.length + uploading < MAX_PHOTOS && (
              <button
                type="button"
                onClick={() => photoInput.current?.click()}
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
                {values.photos.length === 0 ? "Add photos" : "Add more"}
              </button>
            )}
          </div>

          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={onPhotosChosen}
          />
        </CardContent>
      </Card>

      {/* ================= BUSINESS ================= */}
      <Card>
        <CardHeader>
          <CardTitle>Business details</CardTitle>
        </CardHeader>
        <CardContent style={{ display: "grid", gap: 16 }}>
          <div style={twoCol}>
            <div style={field}>
              <Label htmlFor="businessName">Business name</Label>
              <Input
                id="businessName"
                value={values.businessName}
                onChange={(e) => set("businessName", e.target.value)}
                required
                maxLength={100}
              />
            </div>
            <div style={field}>
              <Label htmlFor="category">Business type</Label>
              <div style={{ position: "relative" }}>
                <select
                  id="category"
                  value={values.category}
                  onChange={(e) => set("category", e.target.value)}
                  required
                  className="border-input bg-transparent text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] border"
                  style={{
                    width: "100%",
                    height: 36,
                    borderRadius: 8,
                    padding: "0 36px 0 12px",
                    appearance: "none",
                    WebkitAppearance: "none",
                    cursor: "pointer",
                  }}
                >
                  <option value="">Select your business type</option>
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="text-muted-foreground"
                  style={{
                    position: "absolute",
                    right: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                    width: 16,
                    height: 16,
                    pointerEvents: "none",
                  }}
                />
              </div>
            </div>
          </div>

          <div style={twoCol}>
            <div style={field}>
              <Label htmlFor="location">Location</Label>
              {(() => {
                // an old free-text location (e.g. "Bangsar") stays as an option until changed.
                const current = normalizeState(values.location) ?? values.location
                const legacy = current && !(MALAYSIAN_STATES as readonly string[]).includes(current)
                return (
                  <div style={{ position: "relative" }}>
                    <select
                      id="location"
                      value={current}
                      onChange={(e) => set("location", e.target.value)}
                      required
                      className="border-input bg-transparent text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] border"
                      style={{
                        width: "100%",
                        height: 36,
                        borderRadius: 8,
                        padding: "0 36px 0 12px",
                        appearance: "none",
                        WebkitAppearance: "none",
                        cursor: "pointer",
                      }}
                    >
                      <option value="">Select a state</option>
                      {legacy && <option value={current}>{current}</option>}
                      {MALAYSIAN_STATES.map((state) => (
                        <option key={state} value={state}>
                          {state}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="text-muted-foreground"
                      style={{
                        position: "absolute",
                        right: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        width: 16,
                        height: 16,
                        pointerEvents: "none",
                      }}
                    />
                  </div>
                )
              })()}
            </div>
            <div style={field}>
              <Label htmlFor="occasions">Occasions</Label>
              <Input
                id="occasions"
                value={values.occasions}
                onChange={(e) => set("occasions", e.target.value)}
                placeholder="Weddings, Birthdays, Corporate"
                maxLength={400}
              />
            </div>
          </div>

          <div style={field}>
            <Label htmlFor="description">About your business</Label>
            <textarea
              id="description"
              value={values.description}
              onChange={(e) => set("description", e.target.value)}
              rows={6}
              maxLength={3000}
              placeholder="Tell planners what you offer and what makes you different."
              className="border-input bg-transparent placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 border text-sm shadow-xs outline-none focus-visible:ring-[3px]"
              style={{ width: "100%", borderRadius: 8, padding: "10px 12px", resize: "vertical", minHeight: 120 }}
            />
            <span className="text-xs text-muted-foreground" style={{ textAlign: "right" }}>
              {values.description.length}/3000
            </span>
          </div>
        </CardContent>
      </Card>

      {/* ================= CONTACT ================= */}
      <Card>
        <CardHeader>
          <CardTitle>Contact</CardTitle>
          <CardDescription>Shown on your public page.</CardDescription>
        </CardHeader>
        <CardContent style={{ display: "grid", gap: 16 }}>
          <div style={twoCol}>
            <div style={field}>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={values.email}
                onChange={(e) => set("email", e.target.value)}
                required
              />
            </div>
            <div style={field}>
              <Label htmlFor="phoneNumber">Phone number</Label>
              <Input
                id="phoneNumber"
                type="tel"
                value={values.phoneNumber}
                onChange={(e) => set("phoneNumber", e.target.value)}
                placeholder="+60 12-345 6789"
                maxLength={25}
              />
            </div>
          </div>

          {emailChanged && (
            <div
              className="border border-amber-200 bg-amber-50 text-amber-900"
              style={{ borderRadius: 10, padding: 14, display: "grid", gap: 10 }}
            >
              <p className="text-sm">
                This is also your sign-in email. We&apos;ll send a verification link to the new
                address, and you&apos;ll need to verify it before your next sign-in.
              </p>
              <div style={field}>
                <Label htmlFor="currentPassword">Current password</Label>
                <Input
                  id="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="bg-background"
                />
              </div>
            </div>
          )}

          {emailNotice && (
            <div
              className="border border-sky-200 bg-sky-50 text-sky-900 text-sm"
              style={{ borderRadius: 10, padding: 14, display: "flex", gap: 10 }}
            >
              <MailWarning style={{ width: 16, height: 16, flexShrink: 0, marginTop: 2 }} />
              <span>{emailNotice}</span>
            </div>
          )}

          <div style={field}>
            <Label htmlFor="website">Website</Label>
            <Input
              id="website"
              value={values.website}
              onChange={(e) => set("website", e.target.value)}
              placeholder="yourbusiness.com"
              maxLength={300}
            />
          </div>
        </CardContent>
      </Card>

      {/* ================= PAYMENT QR ================= */}
      <Card>
        <CardHeader>
          <CardTitle>Payment QR</CardTitle>
          <CardDescription>
            Upload your DuitNow or bank QR code so planners can pay you. You can have one QR;
            uploading a new one replaces the old one.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            {/* Preview / upload box */}
            {qrUploading ? (
              <div className="flex aspect-square w-full max-w-[220px] items-center justify-center rounded-xl border border-border bg-muted/40">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : values.paymentQrUrl ? (
              <label
                htmlFor="payment-qr-input"
                className="group relative block aspect-square w-full max-w-[220px] cursor-pointer overflow-hidden rounded-xl border border-border bg-white p-3"
                aria-label="Replace payment QR"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={values.paymentQrUrl}
                  alt="Payment QR code"
                  className="h-full w-full object-contain"
                />
              </label>
            ) : (
              <label
                htmlFor="payment-qr-input"
                className="flex aspect-square w-full max-w-[220px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <QrCode className="h-8 w-8" />
                <span className="font-medium">Upload QR</span>
                <span className="px-4 text-center text-xs">JPG or PNG, up to {MAX_FILE_MB} MB</span>
              </label>
            )}

            {/* Actions + tips */}
            <div className="flex w-full max-w-[220px] flex-col gap-2 sm:max-w-none sm:flex-1">
              {values.paymentQrUrl && !qrUploading && (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 sm:flex-none"
                    onClick={() => qrInput.current?.click()}
                  >
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Replace
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 text-red-600 hover:text-red-700 sm:flex-none"
                    onClick={() => set("paymentQrUrl", "")}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Remove
                  </Button>
                </div>
              )}
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground sm:mt-1">
                <li>Use a clear, straight-on screenshot of the QR from your banking app.</li>
                <li>Make sure the account name matches your business.</li>
              </ul>
            </div>
          </div>

          {/* Visually hidden (not display:none) so every browser lets it open the picker */}
          <input
            ref={qrInput}
            id="payment-qr-input"
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            onChange={onQrChosen}
          />
        </CardContent>
      </Card>

      {/* ================= SOCIAL ================= */}
      <Card>
        <CardHeader>
          <CardTitle>Social media</CardTitle>
          <CardDescription>
            Paste a link or just your username. Planners can tap the logos on your page to visit
            you.
          </CardDescription>
        </CardHeader>
        <CardContent style={{ display: "grid", gap: 14 }}>
          {SOCIAL_PLATFORMS.map((p) => (
            <div key={p.key} style={field}>
              <Label htmlFor={`social-${p.key}`}>{p.label}</Label>
              <div style={{ position: "relative" }}>
                <span
                  style={{
                    position: "absolute",
                    left: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                    display: "flex",
                    pointerEvents: "none",
                  }}
                >
                  <SocialIcon platform={p.key} size={16} />
                </span>
                <Input
                  id={`social-${p.key}`}
                  value={values.socials[p.key]}
                  onChange={(e) => setSocial(p.key, e.target.value)}
                  placeholder={p.placeholder}
                  maxLength={300}
                  style={{ paddingLeft: 38 }}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* ================= SAVE BAR ================= */}
      <div
        className="border border-border bg-background/95 shadow-lg backdrop-blur"
        style={{
          position: "sticky",
          bottom: 16,
          zIndex: 20,
          borderRadius: 14,
          padding: "12px 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <span className={error ? "text-sm text-red-600" : "text-sm text-muted-foreground"}>
          {error ?? (dirty ? "You have unsaved changes" : "All changes saved")}
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          <Button
            type="button"
            variant="ghost"
            disabled={!dirty || busy}
            onClick={() => {
              setValues(saved)
              setCurrentPassword("")
              setError(null)
            }}
          >
            Discard
          </Button>
          <Button type="submit" disabled={!dirty || busy}>
            {saving && <Loader2 className="animate-spin" style={{ width: 16, height: 16, marginRight: 8 }} />}
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </div>
    </form>
  )
}

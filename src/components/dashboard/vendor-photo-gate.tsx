"use client"

import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ImagePlus, Loader2 } from "lucide-react"

/** Pages a vendor can still open before adding their photos */
const ALLOWED = ["/dashboard/profile"]

/**
 * Locks the dashboard for vendors with fewer than `min` photos.
 * Every other dashboard page sends them to Profile, where a banner explains why.
 * Once they save 3 photos, the profile form refreshes the page and everything unlocks.
 */
export function VendorPhotoGate({
  photoCount,
  min = 3,
  children,
}: {
  photoCount: number
  min?: number
  children: React.ReactNode
}) {
  const pathname = usePathname() ?? ""
  const router = useRouter()

  const locked = photoCount < min
  const onAllowedPage = ALLOWED.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  const mustLeave = locked && !onAllowedPage

  useEffect(() => {
    if (mustLeave) router.replace("/dashboard/profile")
  }, [mustLeave, router])

  // Don't show the locked page while we move them to Profile
  if (mustLeave) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!locked) return <>{children}</>

  const missing = min - photoCount

  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100">
            <ImagePlus className="h-5 w-5" />
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-semibold">
              Add {missing} more photo{missing === 1 ? "" : "s"} to unlock your dashboard
            </p>
            <p className="mt-0.5 leading-relaxed">
              Every vendor needs at least {min} photos before using Gaffers ({photoCount}/{min}{" "}
              added). Upload them in the Photos section below, then press{" "}
              <span className="font-semibold">Save changes</span>.
            </p>
          </div>
        </div>
      </div>
      {children}
    </>
  )
}

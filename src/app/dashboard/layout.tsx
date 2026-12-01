import type { Metadata, Viewport } from "next"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { VendorPhotoGate } from "@/components/dashboard/vendor-photo-gate"

export const metadata: Metadata = {
  title: "Gaffers — Event Dashboard",
  description: "Plan your events and book vendors with Gaffers.",
  generator: "v0.app",
  icons: {
    icon: [
      {
        url: "/icon-light-32x32.png",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/icon-dark-32x32.png",
        media: "(prefers-color-scheme: dark)",
      },
      {
        url: "/icon.svg",
        type: "image/svg+xml",
      },
    ],
    apple: "/apple-icon.png",
  },
}

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "white" },
    { media: "(prefers-color-scheme: dark)", color: "black" },
  ],
}

const MIN_PHOTOS = 3

/**
 * Wraps every /dashboard page.
 * Vendors with fewer than 3 photos see their dashboard greyed out, with a popup
 * to upload photos (Profile settings stays fully usable).
 * Planners and admins are not affected.
 */
export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const session = await auth()

  if (session?.user?.role !== "VENDOR" || !session.user.id) {
    return <>{children}</>
  }

  const profile = await prisma.vendorProfile.findUnique({
    where: { userId: session.user.id },
    select: { imageUrl: true, galleryImages: true },
  })

  // Main photo first, then the rest; a vendor with no profile yet has none
  const photos = Array.from(
    new Set([profile?.imageUrl, ...(profile?.galleryImages ?? [])].filter(Boolean) as string[])
  )

  return (
    <VendorPhotoGate photos={photos} min={MIN_PHOTOS}>
      {children}
    </VendorPhotoGate>
  )
}

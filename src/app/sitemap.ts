import type { MetadataRoute } from "next"
import { prisma } from "@/lib/prisma"

/** https://gaffersapp.com/sitemap.xml — tells Google every public page, including each approved vendor */
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://gaffersapp.com").replace(/\/$/, "")

// Rebuild at most once an hour, so new vendors appear without a redeploy
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = [
    { url: `${SITE}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/vendors`, changeFrequency: "daily", priority: 0.9 },
  ]

  try {
    const vendors = await prisma.vendorProfile.findMany({
      // Approval is stored on the vendor's user account (User.vendorStatus)
      where: { user: { vendorStatus: "APPROVED" } },
      select: { id: true },
    })
    for (const v of vendors) {
      pages.push({ url: `${SITE}/vendors/${v.id}`, changeFrequency: "weekly", priority: 0.8 })
    }
  } catch (err) {
    // Never break the sitemap if the database is briefly unreachable
    console.error("[sitemap]", err)
  }

  return pages
}

import { prisma } from "@/lib/prisma"

/**
 * Hidden data for Google about a vendor: business name, photo, area, and star rating
 * from planners' reviews. Can earn stars next to the vendor in Google results.
 * Put <VendorJsonLd vendor={vendor} /> anywhere in the vendor page.
 */
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://gaffersapp.com").replace(/\/$/, "")

type Vendor = {
  id: string
  businessName: string
  description?: string | null
  category?: string | null
  location?: string | null
  imageUrl?: string | null
  phoneNumber?: string | null
}

const absolute = (url?: string | null) =>
  url ? (url.startsWith("http") ? url : `${SITE}${url.startsWith("/") ? "" : "/"}${url}`) : undefined

export async function VendorJsonLd({ vendor }: { vendor: Vendor }) {
  let ratingValue: number | null = null
  let reviewCount = 0
  let reviews: { rating: number; comment: string | null; createdAt: Date; author: { name: string | null } | null }[] = []

  try {
    const [agg, latest] = await Promise.all([
      prisma.review.aggregate({ where: { vendorId: vendor.id }, _avg: { rating: true }, _count: true }),
      prisma.review.findMany({
        where: { vendorId: vendor.id, comment: { not: null } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { rating: true, comment: true, createdAt: true, author: { select: { name: true } } },
      }),
    ])
    reviewCount = agg._count
    ratingValue = agg._avg.rating
    reviews = latest
  } catch (err) {
    console.error("[vendor-json-ld]", err)
  }

  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": `${SITE}/vendors/${vendor.id}`,
    url: `${SITE}/vendors/${vendor.id}`,
    name: vendor.businessName,
    description: vendor.description || undefined,
    image: absolute(vendor.imageUrl),
    telephone: vendor.phoneNumber || undefined,
    address: vendor.location
      ? { "@type": "PostalAddress", addressLocality: vendor.location, addressCountry: "MY" }
      : undefined,
    areaServed: vendor.location || "Malaysia",
    knowsAbout: vendor.category || undefined,
  }

  // Google only shows stars when there are real reviews
  if (reviewCount > 0 && ratingValue) {
    data.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Number(ratingValue.toFixed(1)),
      reviewCount,
      bestRating: 5,
      worstRating: 1,
    }
    data.review = reviews.map((r) => ({
      "@type": "Review",
      reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 },
      author: { "@type": "Person", name: r.author?.name || "Gaffers planner" },
      datePublished: r.createdAt.toISOString().slice(0, 10),
      reviewBody: r.comment,
    }))
  }

  return (
    <script
      type="application/ld+json"
      // JSON.stringify output is safe here; "<" is escaped so text can't close the tag
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  )
}

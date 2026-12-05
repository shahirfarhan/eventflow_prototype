import type { MetadataRoute } from "next"

/** https://gaffersapp.com/robots.txt — which pages search engines may visit */
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://gaffersapp.com").replace(/\/$/, "")

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Private or useless in search results
        disallow: ["/dashboard", "/api/", "/login", "/register", "/forgot-password", "/vendors/*/book"],
      },
    ],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  }
}

import type { Metadata, Viewport } from 'next'
import './globals.css'
import { SiteHeader } from "@/components/site-header"
import { SessionProvider } from "@/components/session-provider"
import { LocaleProvider } from "@/components/locale-provider"
import { getLocale } from "@/lib/i18n-server"
import { OfflineBanner } from "@/components/offline-banner"

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://gaffersapp.com').replace(/\/$/, '')
const TITLE = 'Gaffers — Find every vendor for your event'
const DESCRIPTION =
  'Gaffers brings photographers, venues, caterers, and every other event vendor into one searchable marketplace. Discover, message, book, and manage your whole event in one app.'

export const metadata: Metadata = {
  // Lets every page use short paths (e.g. "/gaffers_logo.png") for share images and links
  metadataBase: new URL(SITE),
  title: {
    default: TITLE,
    // Pages that set their own title (e.g. vendor pages) use it as-is
    template: '%s',
  },
  description: DESCRIPTION,
  applicationName: 'Gaffers',
  keywords: [
    'event vendors Malaysia',
    'wedding vendors Malaysia',
    'wedding photographer Malaysia',
    'event catering Malaysia',
    'wedding venue Malaysia',
    'vendor perkahwinan',
    'katering majlis',
    'jurugambar perkahwinan',
  ],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: 'Gaffers',
    locale: 'en_MY',
    url: SITE,
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: '/gaffers_logo.png', alt: 'Gaffers' }],
  },
  twitter: {
    card: 'summary',
    title: TITLE,
    description: DESCRIPTION,
    images: ['/gaffers_logo.png'],
  },
  robots: { index: true, follow: true },
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'white' },
    { media: '(prefers-color-scheme: dark)', color: 'black' },
  ],
}

/** Hidden data telling Google who Gaffers is (name, logo, site search) */
const siteJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE}/#organization`,
      name: 'Gaffers',
      url: SITE,
      logo: `${SITE}/gaffers_logo.png`,
      email: 'gaffers.app@gmail.com',
      areaServed: 'MY',
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE}/#website`,
      name: 'Gaffers',
      url: SITE,
      publisher: { '@id': `${SITE}/#organization` },
      inLanguage: ['en-MY', 'ms-MY'],
    },
  ],
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const locale = await getLocale()

  return (
    <html lang={locale}>
      <body className="antialiased">
        <OfflineBanner />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd).replace(/</g, '\\u003c') }}
        />
        <LocaleProvider locale={locale}>
          <SessionProvider>
            <SiteHeader />
            {children}
          </SessionProvider>
        </LocaleProvider>
      </body>
    </html>
  )
}

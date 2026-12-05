// app/dashboard/events/[eventId]/page.tsx
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { notFound, redirect } from "next/navigation"
import Link from "next/link"
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Clock,
  MapPin,
  Pencil,
  Search,
  Users,
  Wallet,
  Building2,
  StickyNote,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { StatusBadge } from "@/components/dashboard/ui"
import { getLocale } from "@/lib/i18n-server"
import { dateLocale, getDictionary } from "@/lib/i18n"

type EventDetailsPageProps = {
  params: Promise<{ eventId: string }>
}

function formatDate(date: Date, dl = "en-GB") {
  return date.toLocaleDateString(dl, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
}

function formatShortDate(date: Date, dl = "en-GB") {
  return date.toLocaleDateString(dl, { day: "numeric", month: "short", year: "numeric" })
}

const rm = (v: unknown) => `RM ${Number(v ?? 0).toLocaleString("en-MY")}`

function formatRange(min: unknown, max: unknown, single?: unknown) {
  if (min != null && max != null) return `${rm(min)} – ${rm(max)}`
  // A budget of 0 means "not set", so don't show "RM 0"
  if (single != null && Number(single) > 0) return rm(single)
  return null
}

/** Bookings that no longer count towards the event (declined or cancelled) */
const INACTIVE = new Set(["REJECTED", "DECLINED", "CANCELLED", "CANCELED"])

/** Order on the page: things needing action first, finished/declined last */
const STATUS_ORDER: Record<string, number> = {
  PENDING: 0,
  ACCEPTED: 1,
  CONFIRMED: 1,
  PAID: 2,
  COMPLETED: 3,
  REJECTED: 4,
  DECLINED: 4,
  CANCELLED: 5,
  CANCELED: 5,
}

function Detail({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon
  label: string
  value: string | null | undefined
}) {
  if (!value) return null
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-muted-foreground">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="font-medium text-foreground">{value}</p>
      </div>
    </div>
  )
}

export default async function EventDetailsPage({ params }: EventDetailsPageProps) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (session.user.role !== "ORGANIZER") redirect("/dashboard")

  const { eventId } = await params
  const locale = await getLocale()
  const dict = getDictionary(locale)
  const t = dict.eventDetails
  const dl = dateLocale(locale)

  const event = await prisma.event.findFirst({
    where: { id: eventId, organizerId: session.user.id },
    include: {
      bookings: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          price: true,
          date: true,
          startTime: true,
          endTime: true,
          createdAt: true,
          vendor: {
            select: { id: true, businessName: true, category: true, imageUrl: true },
          },
          service: { select: { name: true } },
          package: { select: { name: true } },
        },
      },
    },
  })

  if (!event) notFound()

  const time =
    event.startTime && event.endTime
      ? `${event.startTime} – ${event.endTime}`
      : event.startTime ?? null

  const age =
    event.minAge != null && event.maxAge != null
      ? t.years(event.minAge, event.maxAge)
      : null

  const budget = formatRange(event.budgetMin, event.budgetMax, event.budget)

  /* ---------- Vendors ---------- */
  const bookings = [...event.bookings].sort(
    (a, b) =>
      (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) ||
      b.createdAt.getTime() - a.createdAt.getTime()
  )
  const active = bookings.filter((b) => !INACTIVE.has(b.status))
  const activeTotal = active.reduce((sum, b) => sum + Number(b.price ?? 0), 0)
  const vendorCount = new Set(active.map((b) => b.vendor?.id).filter(Boolean)).size

  return (
    <div className="container mx-auto px-4 py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <Link
          href="/dashboard?tab=events"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          {t.backToEvents}
        </Link>

        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex rounded-full bg-brand-muted px-2.5 py-0.5 text-xs font-medium capitalize text-brand">
              {dict.upcomingEvents.types[event.type.toLowerCase()] ?? event.type.toLowerCase()}
            </span>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">{event.title}</h1>
            <p className="mt-1 text-muted-foreground">{formatDate(event.date, dl)}</p>
          </div>
          <Link
            href={`/dashboard/events/${event.id}/edit`}
            className="inline-flex items-center gap-2 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-brand-foreground transition-opacity hover:opacity-90"
          >
            <Pencil className="h-4 w-4" />
            {t.editEvent}
          </Link>
        </header>

        <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
          <h2 className="mb-5 text-lg font-semibold tracking-tight">{t.eventDetails}</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <Detail icon={CalendarDays} label={t.date} value={formatDate(event.date, dl)} />
            <Detail icon={Clock} label={t.time} value={time} />
            <Detail icon={MapPin} label={t.location} value={event.location} />
            <Detail
              icon={Users}
              label={t.expectedGuests}
              value={event.headcount ? t.guestsCount(event.headcount) : null}
            />
            <Detail icon={Users} label={t.ageRange} value={age} />
            <Detail icon={Wallet} label={t.budget} value={budget} />
            <Detail
              icon={Building2}
              label={t.venueType}
              value={event.venueType ? t.venueTypes[event.venueType] ?? event.venueType : null}
            />
            <Detail
              icon={Building2}
              label={t.venueAccess}
              value={event.venueAccess ? t.venueAccesses[event.venueAccess] ?? event.venueAccess : null}
            />
          </div>
        </section>

        {event.notes && (
          <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
              <StickyNote className="h-4 w-4 text-muted-foreground" />
              {t.notes}
            </h2>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
              {event.notes}
            </p>
          </section>
        )}

        {/* ======================================================
            VENDORS
        ====================================================== */}
        <section className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-end justify-between gap-3 p-5 sm:p-6">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">{t.vendors}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {bookings.length === 0 ? t.noVendors : t.vendorSummary(vendorCount, rm(activeTotal))}
              </p>
            </div>
            <Link
              href="/vendors"
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3.5 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
            >
              <Search className="h-4 w-4" />
              {t.findVendors}
            </Link>
          </div>

          {bookings.length > 0 && (
            <ul>
              {bookings.map((b) => {
                const inactive = INACTIVE.has(b.status)
                const what = [b.service?.name, b.package?.name].filter(Boolean).join(" · ")
                const when = [
                  b.date ? formatShortDate(b.date, dl) : null,
                  b.startTime ? (b.endTime ? `${b.startTime} – ${b.endTime}` : b.startTime) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
                const name = b.vendor?.businessName ?? t.vendorFallback

                return (
                  <li
                    key={b.id}
                    className={`flex flex-wrap items-center gap-4 border-t border-border px-5 py-4 sm:px-6 ${
                      inactive ? "opacity-60" : ""
                    }`}
                  >
                    {/* Vendor photo or initial */}
                    {b.vendor?.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={b.vendor.imageUrl}
                        alt=""
                        className="h-12 w-12 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent text-base font-bold text-muted-foreground">
                        {name.charAt(0).toUpperCase()}
                      </span>
                    )}

                    <div className="min-w-0 flex-1 basis-56">
                      <div className="flex flex-wrap items-center gap-2">
                        {b.vendor?.id ? (
                          <Link
                            href={`/vendors/${b.vendor.id}`}
                            className="truncate font-semibold text-foreground hover:underline"
                          >
                            {name}
                          </Link>
                        ) : (
                          <span className="truncate font-semibold text-foreground">{name}</span>
                        )}
                        {b.vendor?.category && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                            {b.vendor.category}
                          </span>
                        )}
                      </div>
                      {what && <p className="mt-0.5 truncate text-sm text-muted-foreground">{what}</p>}
                      {when && <p className="mt-0.5 text-xs text-muted-foreground">{when}</p>}
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`text-sm font-semibold ${
                          inactive ? "text-muted-foreground line-through" : "text-foreground"
                        }`}
                      >
                        {rm(b.price)}
                      </span>
                      <StatusBadge status={b.status} />
                      <Link
                        href="/dashboard/bookings"
                        aria-label={t.viewBooking(name)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

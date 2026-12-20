import Link from "next/link"
import { CalendarPlus, MapPin, Search, Users, Wallet } from "lucide-react"
import { DateBlock, formatRM } from "@/components/dashboard/ui"
import { getDictionary, type Locale } from "@/lib/i18n"
import { MobileSectionLabel } from "@/components/dashboard/vendor-overview"

const MS_PER_DAY = 1000 * 60 * 60 * 24

/** The planner's next event, plus a summary of its vendors and payments */
export type PlannerNextEvent = {
  id: string
  title: string
  date: Date
  location?: string | null
  vendorsBooked: number
  vendorsPaid: number
  stillToPay: number
}

/* ================================================================
   UP NEXT (dark card), planner version: the next event
================================================================ */

export function PlannerUpNextCard({ event, locale }: { event?: PlannerNextEvent; locale?: Locale }) {
  const t = getDictionary(locale ?? "en").dashboard

  if (!event) {
    return (
      <div className="flex min-w-0 flex-col pt-2 md:pt-0">
        <MobileSectionLabel>{t.upNext}</MobileSectionLabel>
        <section className="flex flex-1 flex-col rounded-2xl bg-foreground p-6 text-background">
          <p className="hidden text-xs font-bold uppercase tracking-wider text-background/70 md:block">
            {t.upNext}
          </p>
          <p className="text-lg font-semibold md:mt-4">{t.noUpcomingEvent}</p>
          <p className="mt-1 text-sm text-background/70">{t.noUpcomingEventDesc}</p>
          <Link
            href="/dashboard/events/new"
            className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-background text-sm font-semibold text-foreground transition-opacity hover:opacity-90 lg:mt-auto"
          >
            <CalendarPlus className="h-4 w-4" />
            {t.createEvent}
          </Link>
        </section>
      </div>
    )
  }

  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const eventDay = new Date(event.date)
  eventDay.setHours(0, 0, 0, 0)
  const days = Math.round((eventDay.getTime() - startOfToday.getTime()) / MS_PER_DAY)
  const when = days <= 0 ? t.today : days === 1 ? t.tomorrow : t.inDays(days)

  return (
    <div className="flex min-w-0 flex-col pt-2 md:pt-0">
      <MobileSectionLabel>
        {t.upNext} · {when}
      </MobileSectionLabel>

      <section className="flex flex-1 flex-col gap-5 rounded-2xl bg-foreground p-5 text-background md:p-6">
        <p className="hidden text-xs font-bold uppercase tracking-wider text-background/70 md:block">
          {t.upNext} · {when}
        </p>

        <Link href={`/dashboard/events/${event.id}`} className="flex items-center gap-4">
          <DateBlock date={event.date} tone="brand" size="lg" />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{event.title}</p>
            {event.location && (
              <p className="flex items-center gap-1.5 truncate text-sm text-background/70">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{event.location}</span>
              </p>
            )}
          </div>
        </Link>

        <ul className="space-y-2 text-sm text-background/80">
          <li className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0" />
            {t.vendorsLine(event.vendorsBooked, event.vendorsPaid)}
          </li>
          {event.vendorsBooked > 0 && (
            <li className="flex items-center gap-2">
              <Wallet className="h-4 w-4 shrink-0" />
              {event.stillToPay > 0 ? t.stillToPay(formatRM(event.stillToPay)) : t.allPaidUp}
            </li>
          )}
        </ul>

        <div className="mt-auto grid grid-cols-2 gap-2">
          <Link
            href="/vendors"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-semibold text-background transition-colors hover:bg-white/15"
          >
            <Search className="h-4 w-4" />
            {t.findVendors}
          </Link>
          <Link
            href={`/dashboard/events/${event.id}`}
            className="inline-flex h-11 items-center justify-center rounded-xl bg-background text-sm font-semibold text-foreground transition-opacity hover:opacity-90"
          >
            {t.viewEvent}
          </Link>
        </div>
      </section>
    </div>
  )
}

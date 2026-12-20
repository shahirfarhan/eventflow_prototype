import Link from "next/link"
import {
  ArrowRight,
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  Search,
  Star,
  UserRound,
  Wallet,
} from "lucide-react"
import { redirect } from "next/navigation"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getLocale } from "@/lib/i18n-server"
import { dateLocale, getDictionary, type Dictionary } from "@/lib/i18n"

import { DashboardNav } from "@/components/dashboard/dashboard-nav"
import { Stats } from "@/components/dashboard/stats"
import { UpcomingEvents } from "@/components/dashboard/upcoming-events"
import {
  APP_TIME_ZONE,
  DashboardHeader,
  EmptyState,
  Panel,
  StatCard,
  buttonPrimary,
  formatRM,
} from "@/components/dashboard/ui"
import { SaveVendorButton } from "@/components/save-vendor-button"
import { AvailabilityButton } from "@/components/dashboard/availability-dialog"

import AdminDashboardPage from "./admin/page"
import EventsList from "./events/events-list"
import BookingsList from "./bookings/bookings-list"
import { BudgetTab } from "./budget/budget-tab"
import {
  AttentionCard,
  MobileStats,
  UpNextCard,
  UpcomingBookingsTable,
  type AttentionItem,
} from "@/components/dashboard/vendor-overview"
import { PlannerUpNextCard, type PlannerNextEvent } from "@/components/dashboard/planner-overview"
import { amountPaid, paymentStage } from "@/lib/deposit"

/* ================================================================
   Helpers
================================================================ */

function greeting(t: Dictionary["dashboard"]) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hour12: false,
      timeZone: APP_TIME_ZONE,
    }).format(new Date()),
  )
  if (hour < 12) return t.goodMorning
  if (hour < 18) return t.goodAfternoon
  return t.goodEvening
}

/** "Wednesday, 4 November" / "Rabu, 4 November" */
function todayLabel(dl: string) {
  return new Intl.DateTimeFormat(dl, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: APP_TIME_ZONE,
  }).format(new Date())
}

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; event?: string }>
}) {
  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const locale = await getLocale()
  const t = getDictionary(locale).dashboard
  const dl = dateLocale(locale)

  const role = session.user.role
  const { tab, event: budgetEventId } = await searchParams
  const activeTab = tab ?? "overview"
  const firstName = session.user.name ?? t.there

  // ============================================================
  // ADMIN DASHBOARD
  // ============================================================

  if (role === "ADMIN") {
    // The admin page renders its own tabs (top on desktop, bottom bar on phones)
    return <AdminDashboardPage />
  }

  // ============================================================
  // VENDOR DASHBOARD
  // ============================================================

  if (role === "VENDOR") {
    const vendor = await prisma.vendorProfile.findUnique({
      where: { userId: session.user.id },
      include: { services: true },
    })

    // Vendor has not completed their profile
    if (!vendor) {
      return (
        <div className="min-h-screen bg-background">
          <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
            <DashboardHeader
              eyebrow={todayLabel(dl)}
              title={`${greeting(t)}, ${firstName}`}
              description={t.completeProfileIntro}
            />

            <Panel className="mt-8">
              <EmptyState
                icon={<UserRound className="h-6 w-6" />}
                title={t.completeProfileTitle}
                description={t.completeProfileText}
                action={
                  <Link href="/dashboard/profile" className={buttonPrimary}>
                    {t.completeProfile}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                }
              />
            </Panel>
          </main>
        </div>
      )
    }

    // ============================================================
    // VENDOR DATA
    // ============================================================

    const now = new Date()
    const startOfToday = new Date(now)
    startOfToday.setHours(0, 0, 0, 0)
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
    const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)

    const [upcoming, earned, awaiting, thisMonthCount, lastMonthCount] = await Promise.all([
      // Only future, still-active bookings (no COMPLETED / REJECTED / CANCELLED)
      prisma.booking.findMany({
        where: {
          vendorId: vendor.id,
          status: { in: ["PENDING", "ACCEPTED", "PAYMENT_PENDING", "PAID"] },
          date: { gte: startOfToday },
        },
        include: { organizer: true, service: true, event: true },
        orderBy: { date: "asc" },
        take: 20,
      }),

      // Money in: a booking stays paid after the vendor marks it COMPLETED
      prisma.booking.aggregate({
        where: { vendorId: vendor.id, status: { in: ["PAID", "COMPLETED"] } },
        _sum: { price: true },
        _count: { _all: true },
      }),

      // Accepted by the vendor, not yet paid by the planner
      prisma.booking.aggregate({
        where: { vendorId: vendor.id, status: "ACCEPTED" },
        _sum: { price: true },
        _count: { _all: true },
      }),

      prisma.booking.count({
        where: {
          vendorId: vendor.id,
          status: { notIn: ["REJECTED", "CANCELLED"] },
          date: { gte: startOfMonth, lt: startOfNextMonth },
        },
      }),

      prisma.booking.count({
        where: {
          vendorId: vendor.id,
          status: { notIn: ["REJECTED", "CANCELLED"] },
          date: { gte: startOfLastMonth, lt: startOfMonth },
        },
      }),
    ])

    const pending = upcoming.filter((b) => b.status === "PENDING")
    // Accepted, waiting for the vendor to check the receipt, or paid
    const confirmed = upcoming.filter(
      (b) => b.status === "ACCEPTED" || b.status === "PAYMENT_PENDING" || b.status === "PAID",
    )
    const unpaid = confirmed.filter((b) => b.status === "ACCEPTED")
    const dueToday = confirmed.filter(
      (b) => isSameDay(new Date(b.date), now) && !b.vendorProvidedAt,
    )

    // ---------- Needs your attention ----------
    const attention: AttentionItem[] = []

    if (pending.length > 0) {
      attention.push({
        href: "/dashboard/bookings",
        icon: CalendarDays,
        tone: "brand",
        title: t.newRequests(pending.length),
        detail: pending
          .slice(0, 2)
          .map(
            (b) =>
              `${b.organizer?.name ?? t.planner} · ${b.service?.name ?? t.booking}`, // event names are private to planners
          )
          .join(", "),
        chip: t.replySoon,
      })
    }

    if (dueToday.length > 0) {
      attention.push({
        href: "/dashboard/bookings",
        icon: CheckCircle2,
        tone: "green",
        title: t.markProvided(dueToday.length),
        detail: t.markProvidedDetail,
      })
    }

    if (unpaid.length > 0) {
      const unpaidTotal = unpaid.reduce((sum, b) => sum + Number(b.price), 0)
      attention.push({
        href: "/dashboard/bookings",
        icon: Wallet,
        tone: "blue",
        title: t.awaitingPaymentTitle(unpaid.length),
        detail: t.awaitingPaymentDetail(formatRM(unpaidTotal)),
      })
    }

    if (vendor.services.length === 0) {
      attention.push({
        href: "/dashboard/services",
        icon: BriefcaseBusiness,
        tone: "neutral",
        title: t.addFirstService,
        detail: t.addFirstServiceDetail,
      })
    }

    // ---------- Stats ----------
    const monthDiff = thisMonthCount - lastMonthCount
    const lastMonthName = startOfLastMonth.toLocaleDateString(dl, { month: "long" })
    const earnedCount = earned._count._all
    const awaitingCount = awaiting._count._all

    // Unread messages, for the red count on the Inbox tab (phones)
    const unreadCount = await prisma.message.count({
      where: { receiverId: session.user.id, readAt: null },
    })

    return (
      <div className="min-h-screen bg-background">
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:py-10 lg:px-8">
          {/* HEADER — phones */}
          <div className="flex items-end justify-between gap-3 md:hidden">
            <div className="min-w-0">
              <p className="text-muted-foreground">{greeting(t)},</p>
              <h1 className="truncate font-display text-3xl font-extrabold tracking-tight text-foreground">
                {firstName}
              </h1>
            </div>
            <AvailabilityButton className="h-10 shrink-0 px-3" />
          </div>

          {/* HEADER — tablet / desktop */}
          <div className="hidden md:block">
            <DashboardHeader
              eyebrow={todayLabel(dl)}
              title={`${greeting(t)}, ${firstName}`}
              actions={
                <div className="flex flex-wrap gap-2">
                  {/* Block days off */}
                  <AvailabilityButton />
                  <Link href="/dashboard/services" className={buttonPrimary}>
                    <Plus className="h-4 w-4" />
                    {t.newService}
                  </Link>
                </div>
              }
            />
          </div>

          {/* NAVIGATION: top bar on desktop, bottom tab bar on phones */}
          <div className="md:mt-6">
            <DashboardNav isVendor pendingCount={pending.length} unreadCount={unreadCount} />
          </div>

          {/* ATTENTION + UP NEXT */}
          <div className="mt-6 grid grid-cols-1 gap-6 md:gap-5 lg:grid-cols-3">
            <AttentionCard items={attention} locale={locale} />
            <UpNextCard booking={confirmed[0]} locale={locale} />
          </div>

          {/* STATS — phones */}
          <div className="mt-6 md:hidden">
            <MobileStats
              bookingsThisMonth={thisMonthCount}
              earned={earned._sum.price}
              awaiting={awaiting._sum.price}
              locale={locale}
            />
          </div>

          {/* STATS — tablet / desktop */}
          <div className="mt-5 hidden grid-cols-2 gap-4 md:grid lg:grid-cols-4">
            <StatCard
              label={t.statBookingsMonth}
              value={thisMonthCount}
              hint={t.vsMonth(`${monthDiff >= 0 ? "+" : ""}${monthDiff}`, lastMonthName)}
              tone={monthDiff > 0 ? "positive" : "muted"}
            />
            <StatCard
              label={t.statEarned}
              value={formatRM(earned._sum.price)}
              hint={t.fromPaid(earnedCount)}
            />
            <StatCard
              label={t.statAwaiting}
              value={formatRM(awaiting._sum.price)}
              hint={awaitingCount > 0 ? t.acceptedUnpaid(awaitingCount) : t.nothingOutstanding}
              tone={awaitingCount > 0 ? "warning" : "muted"}
            />
            <StatCard
              label={t.statLiveServices}
              value={vendor.services.length}
              hint={t.listedOnProfile}
            />
          </div>

          {/* UPCOMING BOOKINGS */}
          <div className="mt-6 md:mt-5">
            <UpcomingBookingsTable bookings={upcoming.slice(0, 6)} locale={locale} />
          </div>
        </main>
      </div>
    )
  }

  // ============================================================
  // ORGANIZER DASHBOARD
  // ============================================================

  const events =
    activeTab === "overview" || activeTab === "events" || activeTab === "bookings"
      ? await prisma.event.findMany({
          where: { organizerId: session.user.id },
          orderBy: { date: "asc" },
          include: { _count: { select: { bookings: true } } },
        })
      : []

  const bookings =
    activeTab === "bookings"
      ? await prisma.booking.findMany({
          where: { organizerId: session.user.id },
          include: { organizer: true, service: true, event: true, vendor: true },
          orderBy: { event: { date: "asc" } },
        })
      : []

  const savedVendors =
    activeTab === "saved"
      ? await prisma.savedVendor.findMany({
          where: { userId: session.user.id },
          orderBy: { createdAt: "desc" },
          include: {
            vendor: { include: { services: { select: { basePrice: true } } } },
          },
        })
      : []

  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const upcoming = events.filter((e) => e.date >= startOfToday).slice(0, 5)

  // ============================================================
  // PLANNER OVERVIEW: needs your attention + up next
  // ============================================================

  const plannerAttention: AttentionItem[] = []
  let nextEvent: PlannerNextEvent | undefined

  if (activeTab === "overview") {
    const myBookings = await prisma.booking.findMany({
      where: {
        organizerId: session.user.id,
        status: { in: ["PENDING", "ACCEPTED", "PAYMENT_PENDING", "PAID", "COMPLETED"] },
      },
      select: {
        id: true,
        status: true,
        price: true,
        date: true,
        eventId: true,
        depositAmount: true,
        depositPaidAt: true,
        depositDueAt: true,
        paymentDueAt: true,
        organizerCompletedAt: true,
        vendorCompletedAt: true,
        updatedAt: true,
        vendor: { select: { businessName: true } },
        review: { select: { rating: true } },
      },
      orderBy: { date: "asc" },
    })

    const vendorOf = (b: (typeof myBookings)[number]) => b.vendor?.businessName ?? t.booking
    const shortDate = (d: Date) =>
      d.toLocaleDateString(dl, { day: "numeric", month: "short", timeZone: APP_TIME_ZONE })
    const endOfToday = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000)

    // ---------- 1. Payments due (deposit, balance or full) ----------
    const toPay = myBookings
      .filter((b) => b.status === "ACCEPTED")
      .map((b) => {
        const { amount, part } = paymentStage(b)
        const dueAt = part === "DEPOSIT" ? b.depositDueAt : b.paymentDueAt
        return { b, amount, part, dueAt }
      })
      .sort((x, y) => (x.dueAt?.getTime() ?? Infinity) - (y.dueAt?.getTime() ?? Infinity))

    if (toPay.length > 0) {
      const first = toPay[0]
      const total = toPay.reduce((sum, p) => sum + p.amount, 0)
      const chip = !first.dueAt
        ? undefined
        : first.dueAt < startOfToday
          ? t.overdue
          : first.dueAt < endOfToday
            ? t.dueToday
            : t.dueOn(shortDate(first.dueAt))
      plannerAttention.push({
        href: "/dashboard/bookings",
        icon: Wallet,
        tone: "brand",
        title:
          toPay.length === 1
            ? (first.part === "DEPOSIT" ? t.payDepositTo : first.part === "BALANCE" ? t.payBalanceTo : t.payTo)(
                formatRM(first.amount),
                vendorOf(first.b),
              )
            : t.paymentsDueTitle(toPay.length, formatRM(total)),
        detail: toPay
          .slice(0, 3)
          .map(
            (p) =>
              `${vendorOf(p.b)} ${formatRM(p.amount)}${
                p.part === "DEPOSIT" ? ` (${t.depositWord})` : p.part === "BALANCE" ? ` (${t.balanceWord})` : ""
              }`,
          )
          .join(", "),
        chip,
      })
    }

    // ---------- 2. Paid and the event has happened → mark complete ----------
    const toComplete = myBookings.filter(
      (b) => b.status === "PAID" && b.date < endOfToday && !b.organizerCompletedAt,
    )
    if (toComplete.length > 0) {
      const vendorDone = toComplete.find((b) => b.vendorCompletedAt)
      plannerAttention.push({
        href: "/dashboard/bookings",
        icon: CheckCircle2,
        tone: "green",
        title: t.markCompleteTitle(toComplete.length),
        detail: vendorDone ? t.vendorMarkedDetail(vendorOf(vendorDone)) : t.markCompleteDetail,
      })
    }

    // ---------- 3. Completed in the last 60 days, not reviewed yet ----------
    const sixtyDaysAgo = new Date(startOfToday.getTime() - 60 * 24 * 60 * 60 * 1000)
    const toReview = myBookings.filter(
      (b) => b.status === "COMPLETED" && !b.review && b.updatedAt >= sixtyDaysAgo,
    )
    if (toReview.length > 0) {
      plannerAttention.push({
        href: "/dashboard/bookings",
        icon: Star,
        tone: "blue",
        title: toReview.length === 1 ? t.reviewOne(vendorOf(toReview[0])) : t.reviewMany(toReview.length),
        detail: t.reviewDetail,
      })
    }

    // ---------- 4. Events in the next 90 days with no vendors ----------
    const in90Days = new Date(startOfToday.getTime() + 90 * 24 * 60 * 60 * 1000)
    const activeByEvent = new Map<string, typeof myBookings>()
    for (const b of myBookings) {
      if (b.status === "COMPLETED") continue
      activeByEvent.set(b.eventId, [...(activeByEvent.get(b.eventId) ?? []), b])
    }
    const emptyEvents = events.filter(
      (e) => e.date >= startOfToday && e.date <= in90Days && !activeByEvent.has(e.id),
    )
    if (emptyEvents.length > 0) {
      plannerAttention.push({
        href: "/vendors",
        icon: Search,
        tone: "neutral",
        title: emptyEvents.length === 1 ? t.noVendorsOne(emptyEvents[0].title) : t.noVendorsMany(emptyEvents.length),
        detail: t.noVendorsDetail,
      })
    }

    // ---------- 5. Requests still waiting for the vendor ----------
    const waiting = myBookings.filter((b) => b.status === "PENDING" && b.date >= startOfToday)
    if (waiting.length > 0) {
      plannerAttention.push({
        href: "/dashboard/bookings",
        icon: Clock,
        tone: "neutral",
        title: t.waitingVendors(waiting.length),
        detail: Array.from(new Set(waiting.map(vendorOf))).slice(0, 3).join(", "),
      })
    }

    // ---------- Up next: the next event and its vendors ----------
    const next = events.find((e) => e.date >= startOfToday)
    if (next) {
      const evBookings = (activeByEvent.get(next.id) ?? []).filter((b) => b.status !== "PENDING")
      const doneBookings = myBookings.filter((b) => b.eventId === next.id && b.status === "COMPLETED")
      const all = [...evBookings, ...doneBookings]
      nextEvent = {
        id: next.id,
        title: next.title,
        date: next.date,
        location: (next as { location?: string | null }).location ?? null,
        vendorsBooked: all.length,
        vendorsPaid: all.filter((b) => b.status === "PAID" || b.status === "COMPLETED").length,
        stillToPay: all.reduce((sum, b) => sum + Math.max(0, Number(b.price ?? 0) - amountPaid(b)), 0),
      }
    }
  }

  const headerCopy: Record<string, { title: string; description: string }> = {
    overview: { title: `${greeting(t)}, ${firstName}`, description: t.overviewDesc },
    events: { title: t.myEvents, description: t.myEventsDesc },
    bookings: { title: t.bookings, description: t.bookingsDesc },
    saved: { title: t.savedVendors, description: t.savedVendorsDesc },
    budget: { title: getDictionary(locale).budget.title, description: getDictionary(locale).budget.subtitle },
  }
  const header = headerCopy[activeTab] ?? headerCopy.overview

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {/* HEADER */}
        <DashboardHeader
          eyebrow={todayLabel(dl)}
          title={header.title}
          description={header.description}
          actions={
            // Overview already has a "Create event" button in the Upcoming events card
            activeTab === "events" ? (
              <Link href="/dashboard/events/new" className={buttonPrimary}>
                <CalendarPlus className="h-4 w-4" />
                {t.createEvent}
              </Link>
            ) : undefined
          }
        />

        {/* NAVIGATION */}
        <div className="mt-6">
          <DashboardNav isOrganizer={role === "ORGANIZER"} />
        </div>

        {/* CONTENT */}
        <div className="mt-6">
          {activeTab === "overview" && (
            <div className="space-y-5">
              {/* NEEDS YOUR ATTENTION + UP NEXT (same layout as the vendor dashboard) */}
              <div className="grid grid-cols-1 gap-6 md:gap-5 lg:grid-cols-3">
                <AttentionCard
                  items={plannerAttention}
                  locale={locale}
                  emptyDescription={t.plannerCaughtUpDesc}
                />
                <PlannerUpNextCard event={nextEvent} locale={locale} />
              </div>
              <Stats events={events} locale={locale} />
              <UpcomingEvents events={upcoming} locale={locale} />
            </div>
          )}

          {activeTab === "events" && <EventsList events={events} locale={locale} />}

          {activeTab === "bookings" && (
            <BookingsList bookings={bookings as any} userRole={role} events={events} locale={locale}/>
          )}

          {activeTab === "budget" && (
            <BudgetTab userId={session.user.id!} eventId={budgetEventId} locale={locale} />
          )}

          {activeTab === "vendors" && (
            <Panel>
              <EmptyState
                icon={<Search className="h-5 w-5" />}
                title={t.findVendors}
                description={t.findVendorsDesc}
                action={
                  <Link href="/vendors" className={buttonPrimary}>
                    <Search className="h-4 w-4" />
                    {t.browseVendors}
                  </Link>
                }
              />
            </Panel>
          )}

          {activeTab === "saved" &&
            (savedVendors.length === 0 ? (
              <Panel>
                <EmptyState
                  icon={<Bookmark className="h-5 w-5" />}
                  title={t.noSaved}
                  description={t.noSavedDesc}
                  action={
                    <Link href="/vendors" className={buttonPrimary}>
                      <Search className="h-4 w-4" />
                      {t.browseVendors}
                    </Link>
                  }
                />
              </Panel>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {savedVendors.map(({ vendor }) => {
                  const minPrice =
                    vendor.services.length > 0
                      ? Math.min(...vendor.services.map((s) => s.basePrice))
                      : null

                  return (
                    <div key={vendor.id} className="relative h-full">
                      <SaveVendorButton
                        vendorId={vendor.id}
                        initialSaved
                        className="absolute left-4 top-4 z-10"
                      />
                      <Link href={`/vendors/${vendor.id}`} className="group block h-full">
                        <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-shadow hover:shadow-md">
                          <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
                            {vendor.imageUrl ? (
                              <img
                                src={vendor.imageUrl}
                                alt={`${vendor.businessName} — ${vendor.category}`}
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                loading="lazy"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <span className="text-sm text-muted-foreground">{t.noImageYet}</span>
                              </div>
                            )}
                            <span className="absolute right-4 top-4 rounded-full bg-card/95 px-3 py-1 text-xs font-semibold text-foreground">
                              {vendor.category}
                            </span>
                          </div>
                          <div className="flex flex-1 flex-col gap-2 p-5">
                            <h3 className="text-base font-semibold text-foreground">{vendor.businessName}</h3>
                            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                              <MapPin className="size-4 shrink-0" aria-hidden="true" />
                              {vendor.location}
                            </p>
                            {minPrice !== null && (
                              <p className="mt-auto pt-2 text-sm">
                                <span className="font-semibold text-foreground">
                                  {t.from(formatRM(minPrice))}
                                </span>
                              </p>
                            )}
                          </div>
                        </article>
                      </Link>
                    </div>
                  )
                })}
              </div>
            ))}
        </div>
      </main>
    </div>
  )
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { format, formatDistanceToNow } from "date-fns";
import { ms as msLocale } from "date-fns/locale";

import {
  AlertTriangle,
  Ban,
  CalendarCheck,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  FileText,
  Loader2,
  MessageSquare,
  Receipt,
  Search,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";

import OpenChatButton from "./open-chat-button";
import { PayDialog } from "./pay-dialog";
import { ReviewDialog, Stars } from "./review-dialog";
import { parseAddOns } from "@/lib/add-ons";
import { hasDeposit, paymentStage, roundRM } from "@/lib/deposit";
import { cn } from "@/lib/utils";
import { apiFetch, errorMessage } from "@/lib/api-fetch";
import { useOnce } from "@/lib/use-once";
import {
  APP_TIME_ZONE,
  DateBlock,
  EmptyState,
  StatusBadge,
  buttonPrimary,
  buttonSecondary,
  formatRM,
} from "@/components/dashboard/ui";
import { getDictionary, type Dictionary, type Locale } from "@/lib/i18n";

type BookingsText = Dictionary["bookingsList"];

interface Booking {
  id: string;
  status: string;
  price: number;
  date: string;
  createdAt?: string | Date;
  location: string | null;
  guests: number | null;
  startTime: string | null;
  endTime: string | null;
  minAge: number | null;
  maxAge: number | null;
  venueType: string | null;
  venueAccess: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  specialRequests: string | null;
  vendorProvidedAt: string | null;
  organizerDisputedAt: string | null;
  /** Mutual completion: both sides must mark the booking complete */
  vendorCompletedAt?: string | Date | null;
  organizerCompletedAt?: string | Date | null;
  /** Pay-by-QR: the planner's uploaded receipt, and when it was sent / verified */
  paymentReceiptUrl?: string | null;
  paymentSubmittedAt?: string | Date | null;
  paymentVerifiedAt?: string | Date | null;
  /** Deposit (copied from the service when booked) and payment deadlines */
  depositPercent?: number | null;
  depositAmount?: number | null;
  depositDueAt?: string | Date | null;
  depositReceiptUrl?: string | null;
  depositSubmittedAt?: string | Date | null;
  depositPaidAt?: string | Date | null;
  paymentDueAt?: string | Date | null;
  /** Cancellation: when, by whom ("VENDOR" / "ORGANIZER") and why */
  cancelledAt?: string | Date | null;
  cancelledBy?: string | null;
  cancelReason?: string | null;
  /** Optional extras the planner picked: [{ id, name, price }] */
  addOns?: unknown;
  /** The planner's review of the vendor (null = not reviewed yet) */
  review?: { rating: number; comment: string | null } | null;

  event: {
    id: string;
    title: string;
    date: string;
  };

  service: {
    name: string;
  } | null;

  package: {
    name: string;
  } | null;

  vendor: {
    businessName: string;
    id: string;
    /** The vendor's user account id, needed to find your existing chat with them */
    userId?: string | null;
    /** The vendor's payment QR picture, shown in the Pay now pop-up */
    paymentQrUrl?: string | null;
  };

  organizer?: {
    id: string;
    name: string | null;
    email: string;
  };
}

interface BookingsListProps {
  bookings: Booking[];
  userRole: string;
  events: {
    id: string;
    title: string;
  }[];
  /** "en" or "ms" (defaults to English) */
  locale?: Locale;
}

type Tab = "requests" | "upcoming" | "past";

/** Accepted, being paid, or paid: the booking is going ahead */
const ACTIVE_STATUSES = ["ACCEPTED", "PAYMENT_PENDING", "PAID"];

/* ================================================================
   HELPERS
================================================================ */

/** "2026-12-30" in Malaysia time, so dates compare by calendar day. */
const dayKey = (value: string | Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));

const getBookingName = (booking: Booking, fallback = "Untitled booking") =>
  booking.service?.name ?? booking.package?.name ?? fallback;

const plannerName = (booking: Booking, fallback = "Planner") => booking.organizer?.name ?? fallback;

const timeRange = (booking: Booking) => {
  if (!booking.startTime && !booking.endTime) return null;
  return `${booking.startTime || "?"}${booking.endTime ? ` – ${booking.endTime}` : ""}`;
};

function tabFor(booking: Booking, today: string): Tab {
  const isFuture = dayKey(booking.date) >= today;
  if (booking.status === "PENDING" && isFuture) return "requests";
  if (ACTIVE_STATUSES.includes(booking.status) && isFuture) return "upcoming";
  return "past";
}

/**
 * When a booking last changed: the latest of its timestamps
 * (updatedAt if the table has it, otherwise completion / payment / cancel / created times).
 */
function lastActivity(b: Booking): number {
  const x = b as Booking & { updatedAt?: string | Date | null };
  const times = [
    x.updatedAt,
    b.cancelledAt,
    b.vendorCompletedAt,
    b.organizerCompletedAt,
    b.paymentVerifiedAt,
    b.paymentSubmittedAt,
    b.depositPaidAt,
    b.depositSubmittedAt,
    b.organizerDisputedAt,
    b.vendorProvidedAt,
    b.createdAt,
  ]
    .map((t) => (t ? new Date(t).getTime() : NaN))
    .filter((n) => !Number.isNaN(n));
  return times.length ? Math.max(...times) : 0;
}

/* ================================================================
   MAIN
================================================================ */

export default function BookingsList({ bookings, userRole, events, locale = "en" }: BookingsListProps) {
  const router = useRouter();
  const t = getDictionary(locale).bookingsList;
  const isVendor = userRole === "VENDOR";
  // Admins see every booking but can't act on them
  const isAdmin = userRole === "ADMIN";
  const today = dayKey(new Date());

  const [processingId, setProcessingId] = useState<string | null>(null);
  // Which button is working ("accept", "cancel", "verify"…) so only that one shows a spinner
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const once = useOnce();

  /** Runs one booking action at a time: locks every button, spins the tapped one */
  const runAction = (bookingId: string, action: string, fn: () => Promise<void>) =>
    once(async () => {
      setProcessingId(bookingId);
      setBusyAction(action);
      try {
        await fn();
      } catch (e) {
        toast.error(errorMessage(e));
      } finally {
        setProcessingId(null);
        setBusyAction(null);
      }
    });
  const [query, setQuery] = useState("");
  const [selectedEventId, setSelectedEventId] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Phones: which card is opened as a drop-down (null = all closed)
  const [expandedId, setExpandedId] = useState<string | null>(null);

  /* ---------- Planner review prompt ---------- */
  // Reviews sent on this page (shown straight away, before the page refreshes)
  const [myReviews, setMyReviews] = useState<Record<string, { rating: number; comment: string | null }>>({});
  const [reviewForId, setReviewForId] = useState<string | null>(null);
  const reviewFor = bookings.find((b) => b.id === reviewForId) ?? null;
  const reviewOf = (b: Booking) => myReviews[b.id] ?? b.review ?? null;
  const canReview = !isVendor && !isAdmin;

  /* ---------- Cancelling (vendor or planner, any time before completion) ---------- */
  const [cancelForId, setCancelForId] = useState<string | null>(null);
  const cancelFor = bookings.find((b) => b.id === cancelForId) ?? null;

  // The pop-up only closes once it's gone through; on failure it stays open to retry
  const cancelBooking = (bookingId: string, reason: string) =>
    runAction(bookingId, "cancel", async () => {
      await apiFetch(`/api/bookings/${bookingId}/cancel`, { method: "POST", json: { reason } });
      toast.success(t.bookingCancelled);
      setCancelForId(null);
      router.refresh();
    });

  // On opening the page, prompt once for a completed booking the planner hasn't reviewed
  useEffect(() => {
    if (!canReview) return;
    const due = bookings.find(
      (b) =>
        b.status === "COMPLETED" &&
        b.review === null && // only when the page sends reviews (undefined = unknown)
        !readFlag(`gaffers-review-asked-${b.id}`),
    );
    if (due) {
      setFlag(`gaffers-review-asked-${due.id}`);
      setReviewForId(due.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- Split into tabs ---------- */

  const grouped = useMemo(() => {
    const groups: Record<Tab, Booking[]> = { requests: [], upcoming: [], past: [] };
    for (const b of bookings) groups[tabFor(b, today)].push(b);

    const byDate = (a: Booking, b: Booking) =>
      new Date(a.date).getTime() - new Date(b.date).getTime();
    // Every tab: most recently updated first (new request, accepted, paid, completed, cancelled…)
    // Ties fall back to the event date (soonest first).
    const byLatest = (a: Booking, b: Booking) => lastActivity(b) - lastActivity(a) || byDate(a, b);
    groups.requests.sort(byLatest);
    groups.upcoming.sort(byLatest);
    groups.past.sort(byLatest);
    return groups;
  }, [bookings, today]);

  const [tab, setTab] = useState<Tab>(() =>
    grouped.requests.length > 0 ? "requests" : grouped.upcoming.length > 0 ? "upcoming" : "past",
  );

  /* ---------- Search + event filter ---------- */

  const visible = grouped[tab].filter((b) => {
    if (selectedEventId !== "all" && b.event?.id !== selectedEventId) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [isVendor ? null : b.event?.title, b.organizer?.name, b.vendor?.businessName, getBookingName(b, t.untitledBooking)]
      .filter(Boolean)
      .some((text) => text!.toLowerCase().includes(q));
  });

  const selected = visible.find((b) => b.id === selectedId) ?? visible[0];

  const selectBooking = (id: string) => {
    setSelectedId(id);
    // Tapping the open card again closes its drop-down
    setExpandedId((current) => (current === id ? null : id));
  };

  /* ============================================================
     ACTIONS (unchanged logic)
  ============================================================ */

  const handleStatusUpdate = async (id: string, newStatus: string) => {
    const word = t.statusWords[newStatus] ?? newStatus.toLowerCase();
    if (!confirm(t.confirmStatus(word))) return;

    await runAction(id, `status-${newStatus}`, async () => {
      await apiFetch(`/api/bookings/${id}`, { method: "PUT", json: { status: newStatus } });
      toast.success(t.markedAs(word));
      router.refresh();
    });
  };

  const isEventDay = (booking: Booking) => dayKey(booking.date) === today;

  const markProvided = (bookingId: string) =>
    runAction(bookingId, "provided", async () => {
      await apiFetch(`/api/bookings/${bookingId}/provided`, { method: "POST" });
      toast.success(t.markedProvided);
      router.refresh();
    });

  const dispute = async (bookingId: string) => {
    if (!confirm(t.confirmDispute)) return;

    await runAction(bookingId, "dispute", async () => {
      await apiFetch(`/api/bookings/${bookingId}/dispute`, { method: "POST" });
      toast.success(t.disputeOpened);
      router.refresh();
    });
  };

  const askProvided = (bookingId: string) =>
    runAction(bookingId, "ask", async () => {
      await apiFetch(`/api/bookings/${bookingId}/messages`, {
        method: "POST",
        json: { content: t.askProvidedMessage },
      });
      toast.success(t.messageSent);
    });

  /** Vendor or planner marks a paid booking complete; it's COMPLETED once both have */
  const markComplete = async (bookingId: string) => {
    if (!confirm(t.confirmComplete)) return;

    await runAction(bookingId, "complete", async () => {
      const json = await apiFetch(`/api/bookings/${bookingId}/complete`, { method: "POST" });
      toast.success(json?.completed ? t.bookingCompleted : t.completeWaiting);
      // Planner's click finished the booking → ask for a review right away
      if (json?.completed && canReview) {
        setFlag(`gaffers-review-asked-${bookingId}`);
        setReviewForId(bookingId);
      }
      router.refresh();
    });
  };

  /** Vendor checks the planner's receipt: verify → PAID, reject → back to unpaid */
  // Booking whose payment the vendor is about to verify (shows the confirm pop-up)
  const [verifyForId, setVerifyForId] = useState<string | null>(null);
  const verifyFor = bookings.find((b) => b.id === verifyForId) ?? null;

  const reviewPayment = async (bookingId: string, action: "verify" | "reject", confirmed = false) => {
    // Verify: ask first in a pop-up (it can't be undone)
    if (action === "verify" && !confirmed) {
      setVerifyForId(bookingId);
      return;
    }
    if (
      action === "reject" &&
      !confirm(t.confirmNotReceived)
    )
      return;

    await runAction(bookingId, action, async () => {
      await apiFetch(`/api/bookings/${bookingId}/payment/verify`, { method: "POST", json: { action } });
      toast.success(action === "verify" ? t.paymentVerified : t.paymentNotReceived);
      setVerifyForId(null);
      router.refresh();
    });
  };

  /* ============================================================
     EMPTY (no bookings at all)
  ============================================================ */

  if (bookings.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card">
        <EmptyState
          icon={<CalendarCheck className="h-5 w-5" />}
          title={t.noBookings}
          description={isVendor ? t.noBookingsVendor : t.noBookingsPlanner}
        />
      </div>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "requests", label: t.tabRequests },
    { id: "upcoming", label: t.tabUpcoming },
    { id: "past", label: t.tabPast },
  ];

  return (
    <div className="space-y-6">
      {/* ==========================================================
          TOOLBAR: tabs · event filter · search
      ========================================================== */}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div role="tablist" className="inline-flex min-w-max gap-1 rounded-xl bg-border p-1">
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTab(t.id);
                    setSelectedId(null);
                    setExpandedId(null);
                  }}
                  className={cn(
                    "inline-flex h-10 items-center rounded-lg px-5 text-sm transition-colors",
                    active
                      ? "bg-card font-semibold text-foreground shadow-sm"
                      : "font-medium text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label} · {grouped[t.id].length}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          {!isVendor && events.length > 1 && (
            <div className="relative sm:w-56">
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                aria-label={t.filterByEvent}
                // appearance-none hides the browser's own arrow so ours sits neatly inside
                className="h-11 w-full appearance-none truncate rounded-xl border border-border bg-card pl-3 pr-10 text-base font-medium text-foreground outline-none focus-visible:border-foreground sm:text-sm"
              >
                <option value="all">{t.allEvents}</option>
                {events.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.title}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
            </div>
          )}

          <label className="flex h-11 items-center gap-2 rounded-xl border border-border bg-card px-3 sm:w-72">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isAdmin ? t.searchAdmin : isVendor ? t.searchVendorRole : t.searchPlannerRole
              }
              className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
          </label>
        </div>
      </div>

      {/* ==========================================================
          LIST + DETAIL
      ========================================================== */}

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card">
          <EmptyState
            icon={<CalendarCheck className="h-5 w-5" />}
            title={query || selectedEventId !== "all" ? t.noMatches : t.emptyTitle[tab]}
            description={
              query || selectedEventId !== "all" ? t.tryDifferent : t.emptyDesc[tab]
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-5">
          {/* ---------- LIST ---------- */}
          <div className="min-w-0 space-y-3 lg:col-span-2">
            {visible.map((b) => {
              // Desktop highlights the card shown on the right; phones highlight the opened one
              const activeDesktop = selected?.id === b.id;
              const expanded = expandedId === b.id;
              const counterparty = isAdmin
                ? `${plannerName(b, t.planner)} → ${b.vendor?.businessName ?? t.vendor}`
                : isVendor
                  ? plannerName(b, t.planner)
                  : b.vendor?.businessName;
              return (
                <div key={b.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => selectBooking(b.id)}
                    aria-expanded={expanded}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-2xl border bg-card p-4 text-left transition-colors sm:gap-4 sm:p-5",
                      expanded
                        ? "border-foreground ring-1 ring-foreground"
                        : "border-border hover:border-foreground/30",
                      activeDesktop
                        ? "lg:border-foreground lg:ring-1 lg:ring-foreground"
                        : "lg:border-border lg:ring-0",
                    )}
                  >
                    <DateBlock date={b.date} tone={tab === "past" ? "muted" : "soft"} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        {/* Main line: vendor sees the planner, planner sees the vendor (admin: the event) */}
                        <p className="min-w-0 truncate font-semibold text-foreground">
                          {isAdmin ? b.event?.title ?? t.event : counterparty}
                        </p>
                        <p className="shrink-0 font-semibold text-foreground">{formatRM(b.price)}</p>
                      </div>
                      <p className="truncate text-sm text-muted-foreground">
                        {isAdmin
                          ? `${counterparty} · ${getBookingName(b, t.untitledBooking)}`
                          : isVendor
                            ? getBookingName(b, t.untitledBooking) // event names are private to planners
                            : [getBookingName(b, t.untitledBooking), b.event?.title].filter(Boolean).join(" · ")}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        {b.status === "PENDING" ? (
                          <p className="text-sm font-semibold text-amber-800">
                            {isVendor ? t.waitingYourReply : t.waitingVendor}
                          </p>
                        ) : (
                          <StatusBadge status={b.status} />
                        )}
                        <ChevronDown
                          className={cn(
                            "h-5 w-5 shrink-0 text-muted-foreground transition-transform lg:hidden",
                            expanded && "rotate-180",
                          )}
                        />
                      </div>
                    </div>
                  </button>

                  {/* Phones: details drop down right under the card */}
                  {expanded && (
                    <div className="mt-2 lg:hidden">
                      <BookingDetail
                        compact
                        t={t}
                        locale={locale}
                        booking={b}
                        isEventDay={isEventDay(b)}
                isVendor={isVendor}
                readOnly={isAdmin}
                allBookings={bookings}
                busy={!!processingId}
                busyAction={processingId === b.id ? busyAction : null}
                onStatus={handleStatusUpdate}
                onProvided={markProvided}
                onDispute={dispute}
                onAskProvided={askProvided}
                onReviewPayment={reviewPayment}
                onComplete={markComplete}
                review={reviewOf(b)}
                canReview={canReview}
                onReview={setReviewForId}
                onCancel={setCancelForId}
                      />
                    </div>
                  )}
                </div>
              );
            })}

            {isVendor && tab === "requests" && (
              <p className="px-1 pt-1 text-sm text-muted-foreground">
                {t.replyTip}
              </p>
            )}
          </div>

          {/* ---------- DETAIL (desktop only, sits on the right) ---------- */}
          <div className="hidden min-w-0 lg:sticky lg:top-6 lg:col-span-3 lg:block">
            {selected && (
              <BookingDetail
                t={t}
                locale={locale}
                booking={selected}
                isEventDay={isEventDay(selected)}
                isVendor={isVendor}
                readOnly={isAdmin}
                allBookings={bookings}
                busy={!!processingId}
                busyAction={processingId === selected.id ? busyAction : null}
                onStatus={handleStatusUpdate}
                onProvided={markProvided}
                onDispute={dispute}
                onAskProvided={askProvided}
                onReviewPayment={reviewPayment}
                onComplete={markComplete}
                review={reviewOf(selected)}
                canReview={canReview}
                onReview={setReviewForId}
                onCancel={setCancelForId}
              />
            )}
          </div>
        </div>
      )}

      {verifyFor && (
        <VerifyPaymentDialog
          t={t}
          amount={formatRM(paymentStage(verifyFor).amount)}
          plannerName={plannerName(verifyFor, t.planner)}
          receiptUrl={
            (paymentStage(verifyFor).part === "DEPOSIT" ? verifyFor.depositReceiptUrl : verifyFor.paymentReceiptUrl) ?? null
          }
          busy={processingId === verifyFor.id}
          onClose={() => setVerifyForId(null)}
          onConfirm={() => reviewPayment(verifyFor.id, "verify", true)}
        />
      )}

      {cancelFor && (
        <CancelDialog
          t={t}
          isVendor={isVendor}
          otherName={isVendor ? plannerName(cancelFor, t.planner) : cancelFor.vendor?.businessName ?? t.theVendor}
          paid={cancelFor.status === "PAID" || cancelFor.status === "PAYMENT_PENDING"}
          busy={processingId === cancelFor.id}
          onClose={() => setCancelForId(null)}
          onConfirm={(reason) => cancelBooking(cancelFor.id, reason)}
        />
      )}

      {reviewFor && (
        <ReviewDialog
          open
          bookingId={reviewFor.id}
          vendorName={reviewFor.vendor?.businessName ?? t.theVendor}
          initial={reviewOf(reviewFor)}
          t={t}
          onClose={() => setReviewForId(null)}
          onDone={(r) => {
            setMyReviews((m) => ({ ...m, [reviewFor.id]: r }));
            setReviewForId(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/* Remember which bookings we've already prompted for (per browser; safe if storage is blocked) */
function readFlag(key: string) {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
function setFlag(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    /* ignore */
  }
}

/* ================================================================
   DETAIL PANEL
================================================================ */

function BookingDetail({
  t,
  locale,
  booking,
  compact = false,
  isVendor,
  readOnly = false,
  allBookings,
  busy,
  busyAction = null,
  isEventDay,
  onStatus,
  onProvided,
  onDispute,
  onAskProvided,
  onReviewPayment,
  onComplete,
  review,
  canReview = false,
  onReview,
  onCancel,
}: {
  t: BookingsText;
  locale: Locale;
  booking: Booking;
  /** Phones: the card above already shows the title, so skip it and tighten spacing */
  compact?: boolean;
  isVendor: boolean;
  /** Admin view: details only, no message or action buttons */
  readOnly?: boolean;
  allBookings: Booking[];
  busy: boolean;
  /** The action running on this booking (shows a spinner on that button) */
  busyAction?: string | null;
  isEventDay: boolean;
  onStatus: (id: string, status: string) => void;
  onProvided: (id: string) => void;
  onDispute: (id: string) => void;
  onAskProvided: (id: string) => void;
  onReviewPayment: (id: string, action: "verify" | "reject") => void;
  onComplete: (id: string) => void;
  review?: { rating: number; comment: string | null } | null;
  canReview?: boolean;
  onReview?: (id: string) => void;
  onCancel?: (id: string) => void;
}) {
  const name = getBookingName(booking, t.untitledBooking);
  const planner = plannerName(booking, t.planner);
  /** Spinner in place of the icon on the button that's working */
  const spin = (action: string, icon: React.ReactNode) =>
    busyAction === action ? <Loader2 className="h-4 w-4 animate-spin" /> : icon;
  const dfLocale = locale === "ms" ? { locale: msLocale } : {};
  const ago = (d: string | Date) => formatDistanceToNow(new Date(d), { addSuffix: true, ...dfLocale });
  const isPending = booking.status === "PENDING";
  const live = ACTIVE_STATUSES.includes(booking.status);
  const awaitingVerification = booking.status === "PAYMENT_PENDING";
  const [payOpen, setPayOpen] = useState(false);

  /* ---------- Payments: deposit → balance, or one full payment ---------- */
  const pay = paymentStage(booking); // which payment is due / being checked, and how much
  const withDeposit = hasDeposit(booking);
  const depositAmt = Number(booking.depositAmount ?? 0);
  const balanceAmt = roundRM(Math.max(0, Number(booking.price ?? 0) - depositAmt));
  const fmtDay = (d: string | Date) => format(new Date(d), "d MMM yyyy", dfLocale as any);
  const isOverdue = (d?: string | Date | null) => Boolean(d && new Date(d).getTime() < Date.now());
  // The receipt being checked right now (deposit or balance)
  const currentReceipt = pay.part === "DEPOSIT" ? booking.depositReceiptUrl : booking.paymentReceiptUrl;
  // Payment plan box (deposit/balance or the full-payment deadline). When it shows,
  // it already lists each receipt, so the separate green "Payment verified" box is hidden.
  const showPlan =
    ["ACCEPTED", "PAYMENT_PENDING", "PAID", "COMPLETED"].includes(booking.status) &&
    (withDeposit || Boolean(booking.paymentDueAt));

  /* ---------- Cancelling ---------- */
  const canCancel =
    ["PENDING", "ACCEPTED", "PAYMENT_PENDING", "PAID"].includes(booking.status) && !(isVendor && isPending);

  /* ---------- Mutual completion (only once paid) ---------- */
  const isPaid = booking.status === "PAID";
  const myCompleted = isVendor ? booking.vendorCompletedAt : booking.organizerCompletedAt;
  const otherCompleted = isVendor ? booking.organizerCompletedAt : booking.vendorCompletedAt;
  const otherName = isVendor ? planner : booking.vendor?.businessName ?? t.theVendor;

  /* ---------- Vendor: is that day already taken? ---------- */
  const clash = isVendor
    ? allBookings.find(
        (other) =>
          other.id !== booking.id &&
          ACTIVE_STATUSES.includes(other.status) &&
          dayKey(other.date) === dayKey(booking.date),
      )
    : undefined;

  /* ---------- Info grid ---------- */
  const cells: { label: string; value: string; tone?: "good" | "warn" }[] = [
    { label: t.date, value: format(new Date(booking.date), compact ? "EEE, d MMM yy" : "EEE, d MMM yyyy", dfLocale) },
  ];
  const time = timeRange(booking);
  if (time) cells.push({ label: t.time, value: time });
  if (typeof booking.guests === "number") cells.push({ label: t.guests, value: t.pax(booking.guests) });
  if (booking.location) cells.push({ label: t.venue, value: booking.location });
  cells.push({ label: booking.package ? t.packagePrice : t.price, value: formatRM(booking.price) });

  const setting = [
    booking.venueType === "INDOOR" ? t.indoor : null,
    booking.venueType === "OUTDOOR" ? t.outdoor : null,
    booking.venueAccess === "PRIVATE" ? t.private : null,
    booking.venueAccess === "PUBLIC" ? t.public : null,
  ].filter(Boolean);
  if (setting.length > 0) cells.push({ label: t.setting, value: setting.join(" · ") });

  // Add-ons the planner picked (already included in the price above)
  const pickedAddOns = parseAddOns(booking.addOns);
  if (pickedAddOns.length > 0) {
    cells.push({
      label: locale === "ms" ? "Tambahan" : "Add-ons",
      value: pickedAddOns.map((a) => `${a.name} (+${formatRM(a.price)})`).join(", "),
    });
  }

  if (booking.budgetMin !== null || booking.budgetMax !== null) {
    cells.push({
      label: t.budget,
      value:
        booking.budgetMin !== null && booking.budgetMax !== null
          ? `RM ${booking.budgetMin.toLocaleString()} – ${booking.budgetMax.toLocaleString()}`
          : booking.budgetMin !== null
            ? `RM ${booking.budgetMin.toLocaleString()}+`
            : `${t.upTo} RM ${booking.budgetMax!.toLocaleString()}`,
    });
  }

  if (booking.minAge !== null || booking.maxAge !== null) {
    cells.push({
      label: t.ages,
      value:
        booking.minAge !== null && booking.maxAge !== null
          ? `${booking.minAge} – ${booking.maxAge}`
          : booking.minAge !== null
            ? `${booking.minAge}+`
            : `${t.upTo} ${booking.maxAge}`,
    });
  }

  if (isVendor && isPending) {
    cells.push(
      clash
        ? { label: t.yourCalendar, value: t.bookedFor(`${plannerName(clash, t.planner)} · ${getBookingName(clash, t.untitledBooking)}`), tone: "warn" }
        : { label: t.yourCalendar, value: t.freeThatDay, tone: "good" },
    );
  }

  // Pad to a multiple of 6 so the 2- and 3-column grids have no gaps.
  const blanks = (6 - (cells.length % 6)) % 6;

  const chatDescription =
    [!isVendor && booking.event?.title ? t.chatEvent(booking.event.title) : null, t.chatBooking(name)]
      .filter(Boolean)
      .join(" • ") || undefined;

  return (
    <article
      className={cn(
        "rounded-2xl border border-border bg-card",
        compact ? "p-4 sm:p-5" : "p-6 sm:p-8",
      )}
    >
      {/* Top row */}
      <div className={cn("flex-wrap items-center justify-between gap-3", compact ? "hidden" : "flex")}>
        {isPending ? (
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold tracking-wider text-amber-800">
            {isVendor ? t.newRequest : t.requestSent}
          </span>
        ) : (
          <StatusBadge status={booking.status} />
        )}
        {booking.createdAt && (
          <p className="text-sm text-muted-foreground">
            {isVendor ? t.received : t.sent} {ago(booking.createdAt)}
          </p>
        )}
      </div>

      {/* Title */}
      <h2
        className={cn(
          "mt-5 font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl",
          compact && "hidden",
        )}
      >
        {name}
      </h2>
      <p className={cn("text-muted-foreground", compact ? "text-sm" : "mt-1")}>
        {isVendor ? (
          <>
            {t.requestedBy} <span className="font-semibold text-foreground">{planner}</span>
          </>
        ) : (
          <>
            {t.with}{" "}
            <Link
              href={`/vendors/${booking.vendor?.id}`}
              className="font-semibold text-foreground underline-offset-4 hover:underline"
            >
              {booking.vendor?.businessName ?? t.unknownVendor}
            </Link>
          </>
        )}
        {/* Event name is private to the planner */}
        {!isVendor && booking.event?.title && <> {t.forEvent} {booking.event.title}</>}
        {compact && booking.createdAt && <> · {ago(booking.createdAt)}</>}
      </p>

      {/* Info grid */}
      <dl
        className={cn(
          "grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3",
          compact ? "mt-4" : "mt-6",
        )}
      >
        {cells.map((c) => (
          <div key={c.label} className="min-w-0 bg-card px-3 py-2.5 sm:px-4 sm:py-3">
            <dt className="text-[11px] text-muted-foreground sm:text-xs">{c.label}</dt>
            <dd
              className={cn(
                // Smaller on phones and allowed to wrap, so nothing gets cut off
                "mt-0.5 break-words text-sm font-semibold leading-snug sm:text-base",
                c.tone === "good"
                  ? "text-emerald-700"
                  : c.tone === "warn"
                    ? "text-amber-800"
                    : "text-foreground",
              )}
            >
              {c.value}
            </dd>
          </div>
        ))}
        {Array.from({ length: blanks }).map((_, i) => (
          <div key={`blank-${i}`} aria-hidden className="bg-card" />
        ))}
      </dl>

      {/* Note */}
      {booking.specialRequests && (
        <div className="mt-4 rounded-xl bg-muted px-4 py-3 text-sm leading-relaxed text-foreground sm:mt-5 sm:px-5 sm:py-4 sm:text-base">
          <span className="font-semibold">
            {isVendor ? t.noteFrom(planner) : t.yourNote}
          </span>
          <span className="whitespace-pre-wrap">{booking.specialRequests}</span>
        </div>
      )}

      {booking.organizerDisputedAt && (
        <div className="mt-5 inline-flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
          <AlertTriangle className="h-4 w-4" />
          {t.disputed}
        </div>
      )}

      {/* Payment (pay-by-QR receipt) */}
      {(awaitingVerification || (!showPlan && booking.status !== "ACCEPTED" && booking.paymentReceiptUrl)) && (() => {
        const receiptUrl = awaitingVerification ? currentReceipt : booking.paymentReceiptUrl;
        return (
        <div
          className={cn(
            "mt-4 flex items-start gap-3 rounded-xl border p-3 sm:mt-5 sm:p-4",
            awaitingVerification
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900",
          )}
        >
          {receiptUrl ? (
            <a
              href={receiptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-20 w-16 shrink-0 overflow-hidden rounded-lg border border-black/10 bg-white"
              title={t.openReceipt}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={receiptUrl} alt={t.paymentReceipt} className="h-full w-full object-cover" />
            </a>
          ) : (
            <Receipt className="mt-0.5 h-5 w-5 shrink-0" />
          )}
          <div className="min-w-0 text-sm leading-relaxed">
            <p className="font-semibold">
              {awaitingVerification
                ? isVendor
                  ? pay.part === "DEPOSIT"
                    ? t.plannerSaysPaidDeposit(planner, formatRM(pay.amount))
                    : pay.part === "BALANCE"
                      ? t.plannerSaysPaidBalance(planner, formatRM(pay.amount))
                      : t.plannerSaysPaid(planner, formatRM(pay.amount))
                  : pay.part === "DEPOSIT"
                    ? t.depositReceiptSent
                    : pay.part === "BALANCE"
                      ? t.balanceReceiptSent
                      : t.receiptSentWaiting
                : t.paymentVerified}
            </p>
            <p className="mt-0.5">
              {awaitingVerification
                ? isVendor
                  ? t.checkArrived
                  : t.vendorWillConfirm(booking.vendor?.businessName ?? t.theVendor)
                : booking.paymentVerifiedAt
                  ? t.confirmedAgo(ago(booking.paymentVerifiedAt))
                  : t.vendorConfirmed}
            </p>
            {receiptUrl && (
              <a
                href={receiptUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block font-semibold underline underline-offset-4"
              >
                {t.viewReceipt}
              </a>
            )}
          </div>
        </div>
        );
      })()}

      {/* PAYMENT PLAN: deposit → balance (or one full payment), clear for both sides */}
      {showPlan && (() => {
        const rows = (withDeposit
                ? [
                    {
                      key: "deposit",
                      label: t.depositRow(booking.depositPercent ?? 0),
                      amount: depositAmt,
                      // Deposit receipt stays viewable after it's verified
                      receipt: booking.depositReceiptUrl,
                      state: booking.depositPaidAt
                        ? { text: t.paidOn(fmtDay(booking.depositPaidAt)), tone: "done" as const }
                        : pay.stage === "DEPOSIT_CHECKING"
                          ? { text: t.receiptChecking, tone: "wait" as const }
                          : booking.depositDueAt
                            ? isOverdue(booking.depositDueAt)
                              ? { text: t.overdue(fmtDay(booking.depositDueAt)), tone: "late" as const }
                              : { text: t.dueBy(fmtDay(booking.depositDueAt)), tone: "due" as const }
                            : { text: t.dueAfterAccept(3), tone: "due" as const },
                    },
                    {
                      key: "balance",
                      label: t.balanceRow,
                      amount: balanceAmt,
                      receipt: booking.paymentReceiptUrl,
                      state:
                        booking.status === "PAID" || booking.status === "COMPLETED"
                          ? {
                              text: booking.paymentVerifiedAt ? t.paidOn(fmtDay(booking.paymentVerifiedAt)) : t.paymentVerified,
                              tone: "done" as const,
                            }
                          : pay.stage === "BALANCE_CHECKING"
                            ? { text: t.receiptChecking, tone: "wait" as const }
                            : !booking.depositPaidAt
                              ? {
                                  text: booking.paymentDueAt ? t.dueBy(fmtDay(booking.paymentDueAt)) : t.dueAfterDeposit,
                                  tone: "later" as const,
                                }
                              : booking.paymentDueAt
                                ? isOverdue(booking.paymentDueAt)
                                  ? { text: t.overdue(fmtDay(booking.paymentDueAt)), tone: "late" as const }
                                  : { text: t.dueBy(fmtDay(booking.paymentDueAt)), tone: "due" as const }
                                : { text: t.dueBeforeEvent, tone: "due" as const },
                    },
                  ]
                : [
                    {
                      key: "full",
                      label: t.fullRow,
                      amount: Number(booking.price ?? 0),
                      receipt: booking.paymentReceiptUrl,
                      state:
                        booking.status === "PAID" || booking.status === "COMPLETED"
                          ? {
                              text: booking.paymentVerifiedAt ? t.paidOn(fmtDay(booking.paymentVerifiedAt)) : t.paymentVerified,
                              tone: "done" as const,
                            }
                          : pay.stage === "FULL_CHECKING"
                            ? { text: t.receiptChecking, tone: "wait" as const }
                            : booking.paymentDueAt && isOverdue(booking.paymentDueAt)
                              ? { text: t.overdue(fmtDay(booking.paymentDueAt)), tone: "late" as const }
                              : { text: t.dueBy(fmtDay(booking.paymentDueAt!)), tone: "due" as const },
                    },
                  ]
              );
        const total = Number(booking.price ?? 0);
        const paidSoFar = booking.status === "PAID" || booking.status === "COMPLETED" ? total : booking.depositPaidAt ? depositAmt : 0;
        const fullyPaid = paidSoFar >= total && total > 0;
        const pct = total > 0 ? Math.min(100, Math.round((paidSoFar / total) * 100)) : 0;
        return (
          <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card sm:mt-5">
            {/* Header: title + how much is paid */}
            <div className="flex items-center justify-between gap-3 px-4 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t.paymentPlan}</p>
              {fullyPaid ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                  {t.planFullyPaid}
                </span>
              ) : (
                <span className="text-xs font-medium text-muted-foreground">
                  {t.planPaidOf(formatRM(paidSoFar), formatRM(total))}
                </span>
              )}
            </div>
            <div className="mx-4 mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn("h-full rounded-full", fullyPaid ? "bg-emerald-500" : "bg-primary")}
                style={{ width: `${pct}%` }}
              />
            </div>

            {/* One row per payment */}
            <ul className="mt-3 divide-y divide-border border-t border-border">
              {rows.map((row) => (
                <li key={row.key} className="flex items-center gap-3 px-4 py-3">
                  <span
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                      row.state.tone === "done"
                        ? "bg-emerald-50 text-emerald-700"
                        : row.state.tone === "late"
                          ? "bg-red-50 text-red-700"
                          : row.state.tone === "wait"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-muted text-muted-foreground",
                    )}
                  >
                    {row.state.tone === "done" ? (
                      <Check className="h-4 w-4" />
                    ) : row.state.tone === "late" ? (
                      <AlertTriangle className="h-4 w-4" />
                    ) : (
                      <Clock className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{row.label}</p>
                    <p
                      className={cn(
                        "mt-0.5 text-xs",
                        row.state.tone === "late"
                          ? "font-semibold text-red-600"
                          : row.state.tone === "done"
                            ? "text-emerald-700"
                            : "text-muted-foreground",
                      )}
                    >
                      {row.state.text}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-semibold tabular-nums text-foreground">{formatRM(row.amount)}</span>
                    {row.receipt && (
                      <a
                        href={row.receipt}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        {t.planReceipt}
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {/* Total */}
            {rows.length > 1 && (
              <div className="flex items-center justify-between border-t border-border bg-muted/40 px-4 py-3">
                <span className="text-sm font-semibold text-foreground">{t.planTotal}</span>
                <span className="text-sm font-bold tabular-nums text-foreground">{formatRM(total)}</span>
              </div>
            )}
          </div>
        );
      })()}

      {/* Completed by both sides → invoice */}
      {booking.status === "COMPLETED" && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 sm:mt-5 sm:p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <FileText className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1" style={{ flexBasis: 200 }}>
            <p className="text-sm font-semibold text-foreground">{t.invoiceTitle}</p>
            <p className="text-sm text-muted-foreground">{t.invoiceDesc}</p>
          </div>
          <Link
            href={`/dashboard/bookings/${booking.id}/invoice`}
            target="_blank"
            rel="noopener"
            className={buttonPrimary}
          >
            <FileText className="h-4 w-4" />
            {t.generateInvoice}
          </Link>
        </div>
      )}

      {/* Planner: review the vendor once completed */}
      {booking.status === "COMPLETED" && canReview && (
        review ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 sm:p-4">
            <div className="min-w-0 flex-1" style={{ flexBasis: 200 }}>
              <p className="text-sm font-semibold text-foreground">{t.yourReview}</p>
              <div className="mt-1">
                <Stars value={review.rating} size={16} />
              </div>
              {review.comment && (
                <p className="mt-1 text-sm text-muted-foreground" style={{ whiteSpace: "pre-wrap" }}>
                  {review.comment}
                </p>
              )}
            </div>
            <button type="button" className={buttonSecondary} onClick={() => onReview?.(booking.id)}>
              {t.editReview}
            </button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-amber-500">
              <Star className="h-5 w-5 fill-amber-400" />
            </span>
            <div className="min-w-0 flex-1" style={{ flexBasis: 200 }}>
              <p className="text-sm font-semibold text-amber-950">
                {t.reviewPromptTitle(booking.vendor?.businessName ?? t.theVendor)}
              </p>
              <p className="text-sm text-amber-900">{t.reviewPromptDesc}</p>
            </div>
            <button type="button" className={buttonPrimary} onClick={() => onReview?.(booking.id)}>
              <Star className="h-4 w-4" />
              {t.leaveReview}
            </button>
          </div>
        )
      )}

      {/* Cancelled: who cancelled and why */}
      {booking.status === "CANCELLED" && booking.cancelledBy && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm leading-relaxed text-red-900 sm:mt-5 sm:p-4">
          <Ban className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold">
              {(booking.cancelledBy === "VENDOR") === isVendor
                ? t.cancelledByYou
                : t.cancelledByOther(
                    booking.cancelledBy === "VENDOR" ? booking.vendor?.businessName ?? t.theVendor : planner,
                  )}
              {booking.cancelledAt ? ` · ${format(new Date(booking.cancelledAt), "d MMM yyyy", dfLocale)}` : ""}
            </p>
            {booking.cancelReason && (
              <p className="mt-0.5" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {t.cancelReasonShown}: {booking.cancelReason}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Completion: who has confirmed so far */}
      {isPaid && !readOnly && (myCompleted || otherCompleted) && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm leading-relaxed text-sky-900 sm:mt-5 sm:p-4">
          <Check className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold">
              {myCompleted ? t.waitingOther(otherName) : t.otherMarked(otherName)}
            </p>
            <p className="mt-0.5">{myCompleted ? t.waitingOtherDesc : t.otherMarkedDesc}</p>
          </div>
        </div>
      )}

      {/* Actions (hidden for admins, who only view) */}
      {!readOnly && (
      <>
      <div
        className={cn(
          "flex flex-col gap-2 border-t border-border sm:flex-row sm:flex-wrap sm:items-center",
          compact ? "mt-4 pt-4" : "mt-6 pt-6",
        )}
      >
        {/* Re-opens your existing conversation with them if there is one */}
        <OpenChatButton
          bookingId={booking.id}
          // Must be the other person's USER id (booking.vendor.id is the vendor profile id)
          peerUserId={isVendor ? booking.organizer?.id : booking.vendor.userId}
          // Just the other person's name, like the inbox
          fallbackTitle={isVendor ? planner : booking.vendor.businessName}
          // The chat shows "Enquiry about <service>" for this booking
          serviceName={name}
          vendorName={booking.vendor?.businessName}
          fallbackDescription={chatDescription}
          className={buttonSecondary}
          disabled={busy}
        >
          <MessageSquare className="h-4 w-4" />
          {isVendor ? t.message : t.messageVendor}
        </OpenChatButton>

        <div className="flex flex-col gap-2 sm:ml-auto sm:flex-row">
          {/* Vendor → Decline / Accept */}
          {isVendor && isPending && (
            <>
              <button
                type="button"
                className={cn(buttonSecondary, "text-red-700")}
                onClick={() => onStatus(booking.id, "REJECTED")}
                disabled={busy}
              >
                {spin("status-REJECTED", <X className="h-4 w-4" />)}
                {t.decline}
              </button>
              <button
                type="button"
                className={buttonPrimary}
                onClick={() => onStatus(booking.id, "ACCEPTED")}
                disabled={busy}
              >
                {spin("status-ACCEPTED", <Check className="h-4 w-4" />)}
                {t.acceptBooking}
              </button>
            </>
          )}

          {/* Vendor or planner → Cancel (any time before completion; vendors decline pending requests instead) */}
          {canCancel && (
            <button
              type="button"
              className={cn(buttonSecondary, "text-red-700")}
              onClick={() => onCancel?.(booking.id)}
              disabled={busy}
            >
              <Ban className="h-4 w-4" />
              {isPending ? t.cancelRequest : t.cancelBooking}
            </button>
          )}

          {/* Organizer → Pay */}
          {!isVendor && booking.status === "ACCEPTED" && (
            <button
              type="button"
              className={buttonPrimary}
              onClick={() => setPayOpen(true)}
              disabled={busy}
            >
              <CreditCard className="h-4 w-4" />
              {pay.part === "DEPOSIT"
                ? t.payDeposit(formatRM(pay.amount))
                : pay.part === "BALANCE"
                  ? t.payBalance(formatRM(pay.amount))
                  : t.payNow}
            </button>
          )}

          {/* Vendor → Check the receipt */}
          {isVendor && awaitingVerification && (
            <>
              <button
                type="button"
                className={cn(buttonSecondary, "text-red-700")}
                onClick={() => onReviewPayment(booking.id, "reject")}
                disabled={busy}
              >
                {spin("reject", <X className="h-4 w-4" />)}
                {t.notReceived}
              </button>
              <button
                type="button"
                className={buttonPrimary}
                onClick={() => onReviewPayment(booking.id, "verify")}
                disabled={busy}
              >
                {spin("verify", <ShieldCheck className="h-4 w-4" />)}
                {t.verifyPayment}
              </button>
            </>
          )}

          {/* Vendor → Service provided (on the day) */}
          {isVendor && live && isEventDay && !booking.vendorProvidedAt && (
            <button
              type="button"
              className={buttonPrimary}
              onClick={() => onProvided(booking.id)}
              disabled={busy}
            >
              {spin("provided", <Check className="h-4 w-4" />)}
              {t.serviceProvided}
            </button>
          )}

          {/* Vendor AND planner → Mark complete (booking completes once both have) */}
          {isPaid && !myCompleted && (
            <button
              type="button"
              className={otherCompleted ? buttonPrimary : buttonSecondary}
              onClick={() => onComplete(booking.id)}
              disabled={busy}
            >
              {spin("complete", <Check className="h-4 w-4" />)}
              {t.markComplete}
            </button>
          )}

          {/* Organizer → Ask vendor (on the day) */}
          {!isVendor && live && isEventDay && !booking.vendorProvidedAt && (
            <button
              type="button"
              className={buttonPrimary}
              onClick={() => onAskProvided(booking.id)}
              disabled={busy}
            >
              {spin("ask", null)}
              {t.askProvidedButton}
            </button>
          )}

          {/* Organizer → Dispute */}
          {!isVendor && live && isEventDay && booking.vendorProvidedAt && !booking.organizerDisputedAt && (
            <button
              type="button"
              className={cn(buttonSecondary, "text-red-700")}
              onClick={() => onDispute(booking.id)}
              disabled={busy}
            >
              {spin("dispute", <Ban className="h-4 w-4" />)}
              {t.dispute}
            </button>
          )}
        </div>
      </div>
      </>
      )}

      {!isVendor && (
        <PayDialog
          open={payOpen}
          onClose={() => setPayOpen(false)}
          bookingId={booking.id}
          amount={pay.amount || booking.price}
          bookingName={name}
          eventTitle={booking.event?.title}
          vendorName={booking.vendor?.businessName ?? t.theVendorLower}
          qrUrl={booking.vendor?.paymentQrUrl}
        />
      )}
    </article>
  );
}


/* ================================================================
   CANCEL DIALOG (vendor or planner)
================================================================ */

function CancelDialog({
  t,
  isVendor,
  otherName,
  paid,
  busy,
  onClose,
  onConfirm,
}: {
  t: BookingsText;
  isVendor: boolean;
  otherName: string;
  paid: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-title"
      onClick={() => !busy && onClose()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        background: "rgba(0,0,0,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-card text-foreground shadow-xl"
        style={{ width: "100%", maxWidth: 440, borderRadius: 20, padding: 24 }}
      >
        <h2 id="cancel-title" className="text-xl font-bold tracking-tight">
          {t.cancelTitle}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t.cancelDesc(otherName)}</p>

        {paid && (
          <div className="mt-4 flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{isVendor ? t.cancelPaidVendor : t.cancelPaidPlanner}</span>
          </div>
        )}

        <label htmlFor="cancel-reason" className="mt-4 block text-sm font-semibold">
          {t.cancelReasonLabel}
        </label>
        <textarea
          id="cancel-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder={t.cancelReasonPh}
          className="mt-1.5 border border-input bg-transparent text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          style={{ width: "100%", borderRadius: 12, padding: "10px 12px", resize: "vertical", boxSizing: "border-box" }}
        />

        <div style={{ marginTop: 16, display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button type="button" className={buttonSecondary} onClick={onClose} disabled={busy}>
            {t.keepBooking}
          </button>
          <button
            type="button"
            className={cn(buttonPrimary, "bg-red-600 text-white hover:bg-red-700")}
            onClick={() => onConfirm(reason)}
            disabled={busy}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}
            {t.confirmCancel}
          </button>
        </div>
      </div>
    </div>
  );
}


/* ================================================================
   VERIFY PAYMENT DIALOG (vendor)
================================================================ */

function VerifyPaymentDialog({
  t,
  amount,
  plannerName,
  receiptUrl,
  busy,
  onClose,
  onConfirm,
}: {
  t: BookingsText;
  amount: string;
  plannerName: string;
  receiptUrl: string | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-title"
      onClick={() => !busy && onClose()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        background: "rgba(0,0,0,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-card text-foreground shadow-xl"
        style={{ width: "100%", maxWidth: 440, borderRadius: 20, padding: 24 }}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <ShieldCheck className="h-5 w-5" />
        </span>
        <h2 id="verify-title" className="mt-3 text-xl font-bold tracking-tight">
          {t.verifyTitle}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.verifyDesc(amount, plannerName)}</p>

        <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3 text-sm leading-relaxed">
          {t.verifyCheck}
          {receiptUrl && (
            <a
              href={receiptUrl}
              target="_blank"
              rel="noopener"
              className="mt-2 inline-flex items-center gap-1.5 font-semibold text-foreground underline underline-offset-4"
            >
              <Receipt className="h-4 w-4" />
              {t.verifyOpenReceipt}
            </a>
          )}
        </div>

        <div style={{ marginTop: 18, display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button type="button" className={buttonSecondary} onClick={onClose} disabled={busy}>
            {t.verifyNotYet}
          </button>
          <button type="button" className={buttonPrimary} onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {t.verifyConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}

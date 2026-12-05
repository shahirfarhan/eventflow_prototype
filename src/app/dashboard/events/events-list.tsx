"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { ms as msLocale } from "date-fns/locale";
import { toast } from "sonner";

import {
  MoreHorizontal,
  Pencil,
  Trash,
  MapPin,
  Wallet,
  CalendarCheck,
  CalendarPlus,
  Plus,
  Eye,
} from "lucide-react";

import { Button } from "@/components/ui/button";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import {
  DateBlock,
  EmptyState,
  buttonPrimary,
  formatRM,
} from "@/components/dashboard/ui";
import { getDictionary, type Locale } from "@/lib/i18n";

interface Event {
  id: string;
  title: string;
  date: string | Date;
  location: string;
  type: string;
  budget: number;
}

interface EventsListProps {
  events: Event[];
  /** "en" or "ms" (defaults to English) */
  locale?: Locale;
}

export default function EventsList({ events, locale = "en" }: EventsListProps) {
  const router = useRouter();
  const dict = getDictionary(locale);
  const t = dict.events;
  const dateOpts = locale === "ms" ? { locale: msLocale } : undefined;
  // "wedding" → "Perkahwinan" in Malay; anything not listed shows as typed
  const typeLabel = (type: string) => dict.upcomingEvents.types[type.toLowerCase()] ?? type;
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    if (!confirm(t.confirmDelete)) {
      return;
    }

    setDeletingId(id);

    try {
      const response = await fetch(`/api/organizer/events/${id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete event");
      }

      toast.success(t.deleted);
      router.refresh();
    } catch (error) {
      toast.error(t.somethingWrong);
    } finally {
      setDeletingId(null);
    }
  };

  /* ============================================================
     EMPTY STATE
  ============================================================ */

  if (events.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card">
        <EmptyState
          icon={<CalendarPlus className="h-5 w-5" />}
          title={t.noEvents}
          description={t.noEventsDesc}
          action={
            <Link href="/dashboard/events/new" className={buttonPrimary}>
              <Plus className="h-4 w-4" />
              {t.createEventShort}
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {/* ==========================================================
          EVENT CARDS
      ========================================================== */}

      {events.map((event) => (
        <article
          key={event.id}
          className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-shadow hover:shadow-md"
          style={{ position: "relative" }}
        >
          {/* Makes the whole card open the event, without putting the menu inside the link */}
          <Link
            href={`/dashboard/events/${event.id}`}
            aria-label={t.open(event.title)}
            style={{ position: "absolute", inset: 0, zIndex: 0 }}
          />

          <div className="flex items-start gap-4 p-5">
            <DateBlock date={event.date} />

            <div className="min-w-0 flex-1">
              <h3 className="truncate text-base font-semibold text-foreground underline-offset-4 group-hover:underline">
                {event.title}
              </h3>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {format(new Date(event.date), "EEE, d MMM yyyy", dateOpts)}
              </p>
              <span className="mt-2 inline-flex rounded-full bg-muted px-2.5 py-1 text-xs font-semibold capitalize text-foreground">
                {typeLabel(event.type)}
              </span>
            </div>

            {/* Event menu (sits above the card link so it opens the menu instead) */}
            <div style={{ position: "relative", zIndex: 10, flexShrink: 0 }}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-9 w-9 shrink-0 rounded-xl p-0">
                  <span className="sr-only">{t.openMenu}</span>
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link href={`/dashboard/events/${event.id}`}>
                    <Eye className="mr-2 h-4 w-4" />
                    {t.viewDetails}
                  </Link>
                </DropdownMenuItem>

                <DropdownMenuItem asChild>
                  <Link href={`/dashboard/events/${event.id}/edit`}>
                    <Pencil className="mr-2 h-4 w-4" />
                    {t.edit}
                  </Link>
                </DropdownMenuItem>

                <DropdownMenuItem onClick={() => router.push("/dashboard/bookings")}>
                  <CalendarCheck className="mr-2 h-4 w-4" />
                  {t.bookings}
                </DropdownMenuItem>

                <DropdownMenuItem
                  className="text-red-600 focus:text-red-600"
                  onClick={() => handleDelete(event.id)}
                  disabled={deletingId === event.id}
                >
                  <Trash className="mr-2 h-4 w-4" />
                  {deletingId === event.id ? t.deleting : t.delete}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            </div>
          </div>

          <div className="mt-auto grid grid-cols-2 gap-4 border-t border-border px-5 py-4 text-sm">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t.location}</p>
              <p className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{event.location}</span>
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t.budget}</p>
              <p className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                <Wallet className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                {formatRM(event.budget)}
              </p>
            </div>
          </div>
        </article>
      ))}

      {/* ==========================================================
          CREATE NEW EVENT CARD
      ========================================================== */}

      <Link
        href="/dashboard/events/new"
        className="flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 text-foreground transition-colors hover:bg-card"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-muted text-brand-strong">
          <Plus className="h-5 w-5" />
        </span>
        <span className="text-sm font-semibold">{t.createNew}</span>
      </Link>
    </div>
  );
}

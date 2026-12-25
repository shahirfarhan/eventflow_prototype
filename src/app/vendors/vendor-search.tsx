"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { CalendarDays, ChevronDown, MapPin, Search, SlidersHorizontal } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { MALAYSIAN_STATES } from "@/lib/malaysia-states"

/** The id every field uses (via form="…"), so fields inside the Filters pop-up submit too */
export const SEARCH_FORM_ID = "vendor-search"

const TEXT = {
  en: {
    what: "What do you need?",
    whatPh: "e.g. photographer, nasi minyak, DJ",
    whatPhShort: "Photographer, catering, DJ…",
    where: "Where",
    anyWhere: "All of Malaysia",
    when: "When",
    search: "Search",
    filters: "Filters",
    filtersOn: (n: number) => `Filters, ${n} on`,
    filterTitle: "More filters",
    filterDesc: "Narrow down by price, guests and event type.",
    minPrice: "Min price (RM)",
    maxPrice: "Max price (RM)",
    guests: "Guests",
    guestsPh: "e.g. 100",
    eventType: "Event type",
    anyType: "Any type",
    clear: "Clear filters",
    apply: "Show vendors",
  },
  ms: {
    what: "Apa yang anda perlukan?",
    whatPh: "cth. jurugambar, nasi minyak, DJ",
    whatPhShort: "Jurugambar, katering, DJ…",
    where: "Lokasi",
    anyWhere: "Seluruh Malaysia",
    when: "Tarikh",
    search: "Cari",
    filters: "Tapis",
    filtersOn: (n: number) => `Tapis, ${n} aktif`,
    filterTitle: "Lagi penapis",
    filterDesc: "Kecilkan carian mengikut harga, tetamu dan jenis acara.",
    minPrice: "Harga min (RM)",
    maxPrice: "Harga maks (RM)",
    guests: "Tetamu",
    guestsPh: "cth. 100",
    eventType: "Jenis acara",
    anyType: "Semua jenis",
    clear: "Kosongkan penapis",
    apply: "Tunjuk vendor",
  },
}

const EVENT_TYPES = ["Wedding", "Corporate", "Birthday", "Other"]

export default function VendorSearch({
  q,
  category,
  location,
  date,
  minPrice,
  maxPrice,
  guests,
  type,
  sort,
  filterCount,
  locale = "en",
}: {
  q?: string
  category?: string
  location?: string
  date?: string
  minPrice?: string
  maxPrice?: string
  guests?: string
  type?: string
  sort?: string
  /** How many filters are on (shown on the Filters button) */
  filterCount: number
  locale?: "en" | "ms"
}) {
  const t = TEXT[locale] ?? TEXT.en
  const formRef = useRef<HTMLFormElement>(null)
  const [open, setOpen] = useState(false)
  // Shorter placeholder on phones so it isn't cut off
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)")
    const update = () => setNarrow(mq.matches)
    update()
    mq.addEventListener?.("change", update)
    return () => mq.removeEventListener?.("change", update)
  }, [])

  // Picking a state or date searches straight away
  const submitNow = () => formRef.current?.requestSubmit()

  const filtersButton = (extra: string) => (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={filterCount ? t.filtersOn(filterCount) : t.filters}
      className={extra}
    >
      <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
      {extra.includes("md:inline-flex") && <span>{t.filters}</span>}
      {filterCount > 0 && (
        <span
          aria-hidden="true"
          className="flex items-center justify-center rounded-full bg-foreground text-[11px] font-bold text-background"
          style={{ minWidth: 20, height: 20, padding: "0 5px" }}
        >
          {filterCount}
        </span>
      )}
    </button>
  )

  return (
    <>
      <form
        id={SEARCH_FORM_ID}
        ref={formRef}
        action="/vendors"
        method="GET"
        className="flex flex-col gap-3 md:flex-row md:items-stretch"
      >
        {/* Keep the category chip while searching */}
        {category && category !== "All" && <input type="hidden" name="category" value={category} />}
        {/* Sort is the "Sort by price" menu below, which belongs to this form */}

        {/* Phones: three separate cards. Desktop: one white bar. */}
        <div className="flex flex-1 flex-col gap-2.5 md:h-[72px] md:flex-row md:items-center md:gap-0 md:rounded-[18px] md:border md:border-border md:bg-card md:py-2 md:pl-5 md:pr-2 md:shadow-[0_6px_20px_rgba(28,25,23,0.06)]">
          {/* WHAT */}
          <label className="flex h-14 min-w-0 cursor-text items-center gap-3 rounded-2xl border border-border bg-card pl-4 pr-1.5 shadow-[0_6px_20px_rgba(28,25,23,0.06)] md:h-auto md:flex-[1.6] md:rounded-none md:border-0 md:bg-transparent md:p-0 md:pr-4 md:shadow-none">
            <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="hidden text-xs font-semibold text-muted-foreground md:block">{t.what}</span>
              <input
                type="search"
                name="q"
                defaultValue={q || ""}
                aria-label={t.what}
                placeholder={narrow ? t.whatPhShort : t.whatPh}
                className="w-full min-w-0 border-0 bg-transparent p-0 text-base text-foreground outline-none placeholder:text-muted-foreground"
              />
            </span>
            {filtersButton(
              "relative flex h-11 w-11 shrink-0 items-center justify-center gap-1 rounded-xl bg-muted text-foreground md:hidden",
            )}
          </label>

          {/* WHERE + WHEN: side by side on phones, part of the bar on desktop */}
          <div className="grid grid-cols-2 gap-2.5 md:contents">
            <label className="relative flex h-[52px] min-w-0 items-center gap-2 rounded-[14px] border border-border bg-card px-3 md:h-14 md:flex-1 md:rounded-none md:border-0 md:border-l md:bg-transparent md:px-[18px]">
              <MapPin className="h-[18px] w-[18px] shrink-0 text-muted-foreground md:h-5 md:w-5" aria-hidden="true" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[11px] font-semibold text-muted-foreground md:text-xs">{t.where}</span>
                <select
                  name="location"
                  defaultValue={location || ""}
                  onChange={submitNow}
                  className="w-full min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 pr-5 text-sm text-foreground outline-none md:text-base"
                  style={{ appearance: "none", WebkitAppearance: "none" }}
                >
                  <option value="">{t.anyWhere}</option>
                  {MALAYSIAN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </span>
              <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </label>

            <label className="flex h-[52px] min-w-0 items-center gap-2 rounded-[14px] border border-border bg-card px-3 md:h-14 md:flex-1 md:rounded-none md:border-0 md:border-l md:bg-transparent md:px-[18px]">
              <CalendarDays className="h-[18px] w-[18px] shrink-0 text-muted-foreground md:h-5 md:w-5" aria-hidden="true" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[11px] font-semibold text-muted-foreground md:text-xs">{t.when}</span>
                <input
                  type="date"
                  name="date"
                  defaultValue={date || ""}
                  onChange={submitNow}
                  className="w-full min-w-0 border-0 bg-transparent p-0 text-sm text-foreground outline-none md:text-base"
                  style={{ appearance: "none", WebkitAppearance: "none", minHeight: 20 }}
                />
              </span>
            </label>
          </div>

          <button
            type="submit"
            className="hidden h-14 shrink-0 items-center gap-2 rounded-[14px] bg-primary px-6 text-base font-bold text-primary-foreground transition-opacity hover:opacity-90 md:inline-flex"
          >
            <Search className="h-[18px] w-[18px]" aria-hidden="true" />
            {t.search}
          </button>
        </div>

        {filtersButton(
          "hidden h-[72px] shrink-0 items-center gap-2.5 rounded-[18px] border border-border bg-card px-5 text-base font-semibold text-foreground transition-colors hover:bg-muted md:inline-flex",
        )}
      </form>

      {/* ============ FILTERS POP-UP (fields belong to the search form) ============ */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t.filterTitle}</DialogTitle>
            <DialogDescription>{t.filterDesc}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="text-sm font-medium">{t.minPrice}</span>
                <input
                  form={SEARCH_FORM_ID}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  name="minPrice"
                  defaultValue={minPrice || ""}
                  className="h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-sm font-medium">{t.maxPrice}</span>
                <input
                  form={SEARCH_FORM_ID}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  name="maxPrice"
                  defaultValue={maxPrice || ""}
                  className="h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="text-sm font-medium">{t.guests}</span>
                <input
                  form={SEARCH_FORM_ID}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  name="guests"
                  defaultValue={guests || ""}
                  placeholder={t.guestsPh}
                  className="h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                />
              </label>
              <label className="relative space-y-1.5">
                <span className="text-sm font-medium">{t.eventType}</span>
                <select
                  form={SEARCH_FORM_ID}
                  name="type"
                  defaultValue={type || ""}
                  className="h-11 w-full rounded-lg border border-input bg-transparent pl-3 pr-9 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  style={{ appearance: "none", WebkitAppearance: "none" }}
                >
                  <option value="">{t.anyType}</option>
                  {EVENT_TYPES.map((e) => (
                    <option key={e} value={e}>
                      {e}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute bottom-3.5 right-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </label>
            </div>
          </div>

          <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link
              href={category && category !== "All" ? `/vendors?category=${encodeURIComponent(category)}` : "/vendors"}
              onClick={() => setOpen(false)}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted"
            >
              {t.clear}
            </Link>
            <button
              type="submit"
              form={SEARCH_FORM_ID}
              onClick={() => setOpen(false)}
              className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              {t.apply}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

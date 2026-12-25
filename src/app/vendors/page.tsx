import { prisma } from "@/lib/prisma";
import { MapPin, Star, X } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import VendorSearch from "./vendor-search";
import CategoryChips from "./category-chips";
import SortSelect from "./sort-select";
import { BUSINESS_TYPES } from "@/lib/business-types";
import { auth } from "@/auth";
import { buttonVariants } from "@/components/ui/button"
import { SaveVendorButton } from "@/components/save-vendor-button";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import LoadMoreGrid from "./load-more-grid";
import { getLocale, getT } from "@/lib/i18n-server";
import { normalizeState, stateNames } from "@/lib/malaysia-states";

export const dynamic = "force-dynamic";

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    q?: string;
    minPrice?: string;
    maxPrice?: string;
    location?: string;
    date?: string;
    guests?: string;
    type?: string;
    /** "price_asc" | "price_desc" (empty = default order) */
    sort?: string;
  }>;
}) {
  const {
    category,
    q,
    minPrice,
    maxPrice,
    location,
    date,
    guests,
    type,
    sort,
  } = await searchParams;

  // ============================================================
  // BUILD FILTERS
  // ============================================================

  // Only approved vendors are shown to planners
  let where: any = { user: { vendorStatus: "APPROVED" } };

  if (category && category !== "All") {
    where.category = category;
  }

    if (q && q.trim().length > 0) {
    const term = q.trim();

    // "What's included" is a list, which Prisma can't partly match ("drone" → "Drone footage"),
    // so find those vendors with a small SQL query first. ILIKE = ignores upper/lower case.
    const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const includedMatches = await prisma.$queryRaw<{ vendorId: string }[]>`
      SELECT DISTINCT "vendorId"
      FROM "Service"
      WHERE array_to_string("includedItems", ' ') ILIKE ${like}
    `;
    const includedVendorIds = includedMatches.map((r) => r.vendorId);

    where.OR = [
      { businessName: { contains: term, mode: "insensitive" } },
      { category: { contains: term, mode: "insensitive" } },
      { occasions: { contains: term, mode: "insensitive" } },
      {
        services: {
          some: {
            OR: [
              { name: { contains: term, mode: "insensitive" } },
              // NEW: the service description
              { description: { contains: term, mode: "insensitive" } },
            ],
          },
        },
      },
      // NEW: anything in a service's "What's included" list
      ...(includedVendorIds.length ? [{ id: { in: includedVendorIds } }] : []),
    ];
  }

  // Location = one of our states. A vendor matches if they're BASED there,
  // or any of their services lists it under "Locations covered".
  // (Kept in AND so it works together with the search box's OR above.)
  // Also matches other spellings, e.g. "Penang" finds vendors saved as "Pulau Pinang".
  const state = normalizeState(location);
  if (state) {
    const names = stateNames(state);
    where.AND = [
      ...(where.AND ?? []),
      {
        OR: [
          ...names.map((n) => ({ location: { contains: n, mode: "insensitive" } })),
          { services: { some: { locationsCovered: { hasSome: names } } } },
        ],
      },
    ];
  }

  if (
    (minPrice && !isNaN(Number(minPrice))) ||
    (maxPrice && !isNaN(Number(maxPrice)))
  ) {
    const priceFilter: any = {};

    if (minPrice && !isNaN(Number(minPrice))) {
      priceFilter.gte = Number(minPrice);
    }

    if (maxPrice && !isNaN(Number(maxPrice))) {
      priceFilter.lte = Number(maxPrice);
    }

    where.services = {
      some: {
        basePrice: priceFilter,
      },
    };
  }

  // ============================================================
  // GET SESSION
  // ============================================================

  const [session, t, locale, totalApproved] = await Promise.all([
    auth(),
    getT(),
    getLocale(),
    // "63 approved vendors" under the title (everyone, before any filter)
    prisma.vendorProfile.count({ where: { user: { vendorStatus: "APPROVED" } } }),
  ]);
  const L = PAGE_TEXT[locale === "ms" ? "ms" : "en"];

  // ============================================================
  // GET VENDORS
  // ============================================================

  const vendors = await prisma.vendorProfile.findMany({
    where,
    include: {
      user: {
        select: {
          name: true,
          email: true,
        },
      },
      services: {
        select: {
          basePrice: true,
        },
      },
      // Every review's stars, for the "★ 4.9 (214)" line on each card
      reviews: { select: { rating: true } },
    },
    orderBy: {
      category: "asc",
    },
  });

  // Existing date availability logic (unchanged), applied up front so the
  // "No vendors found" message and the Load more count use the real list
  const shownVendors = vendors.filter((vendor) => {
    if (date) {
      const d = new Date(date);
      const unavailable = ((vendor.id.length + d.getDate()) % 3) === 0;
      if (unavailable) return false;
    }
    return true;
  });

  // Sort by each vendor's lowest service price. Vendors with no services go last.
  const lowestPrice = (v: (typeof vendors)[number]) =>
    v.services.length ? Math.min(...v.services.map((s) => s.basePrice)) : null;
  if (sort === "price_asc" || sort === "price_desc") {
    shownVendors.sort((a, b) => {
      const pa = lowestPrice(a);
      const pb = lowestPrice(b);
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return sort === "price_asc" ? pa - pb : pb - pa;
    });
  }

  // ============================================================
  // GET CATEGORIES
  // ============================================================

  const canSave = session?.user?.role === "ORGANIZER";
  const savedVendorIds = new Set(
    canSave
      ? (
          await prisma.savedVendor.findMany({
            where: { userId: session!.user!.id },
            select: { vendorId: true },
          })
        ).map((s) => s.vendorId)
      : []
  );

  // ============================================================
  // BOTTOM TAB BAR (phones, signed-in planners and vendors)
  // ============================================================

  const role = session?.user?.role;
  const showTabBar =
    !!session?.user?.id && (role === "VENDOR" || role === "ORGANIZER" || role === "ADMIN");

  const [pendingCount, unreadCount] = showTabBar
    ? await Promise.all([
        role === "VENDOR"
          ? prisma.booking.count({
              where: {
                vendor: { userId: session!.user!.id },
                status: "PENDING",
                // Same as the dashboard: only requests whose date hasn't passed
                date: {
                  gte: new Date(
                    `${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })}T00:00:00+08:00`,
                  ),
                },
              },
            })
          : Promise.resolve(0),
        prisma.message.count({
          where: { receiverId: session!.user!.id, readAt: null },
        }),
      ])
    : [0, 0];

  const allVendors = await prisma.vendorProfile.findMany({
    where: { user: { vendorStatus: "APPROVED" } },
    select: {
      category: true,
    },
    distinct: ["category"],
  });

  // Chips: the official business types that have at least one approved vendor
  const present = new Set(allVendors.map((v) => v.category).filter(Boolean));
  const categories = ["All", ...(BUSINESS_TYPES as readonly string[]).filter((c) => present.has(c))];

  /* ---------- Links that keep the current search ---------- */
  const current: Record<string, string | undefined> = {
    q, category, location, date, minPrice, maxPrice, guests, type, sort,
  };
  const hrefWith = (changes: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...current, ...changes })) {
      if (v && v.trim() && !(k === "category" && v === "All")) params.set(k, v);
    }
    const qs = params.toString();
    return qs ? `/vendors?${qs}` : "/vendors";
  };

  /* ---------- Active filters (removable chips) ---------- */
  const rm = (n: string) => `RM ${Number(n).toLocaleString("en-MY")}`;
  const priceLabel =
    minPrice && maxPrice
      ? `${rm(minPrice)} – ${rm(maxPrice)}`
      : minPrice
        ? `${L.from} ${rm(minPrice)}`
        : maxPrice
          ? `${L.upTo} ${rm(maxPrice)}`
          : null;
  const activeFilters = [
    q?.trim() ? { key: "q", label: `“${q.trim()}”`, href: hrefWith({ q: undefined }) } : null,
    location ? { key: "location", label: normalizeState(location) ?? location, href: hrefWith({ location: undefined }) } : null,
    date
      ? {
          key: "date",
          label: new Date(`${date}T12:00:00`).toLocaleDateString(locale === "ms" ? "ms-MY" : "en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
          href: hrefWith({ date: undefined }),
        }
      : null,
    priceLabel ? { key: "price", label: priceLabel, href: hrefWith({ minPrice: undefined, maxPrice: undefined }) } : null,
    guests ? { key: "guests", label: L.guests(guests), href: hrefWith({ guests: undefined }) } : null,
    type ? { key: "type", label: type, href: hrefWith({ type: undefined }) } : null,
  ].filter((f): f is { key: string; label: string; href: string } => f !== null);
  // The number on the Filters button (the search text itself isn't a filter)
  const filterCount = activeFilters.filter((f) => f.key !== "q").length;

  // ============================================================
  // PAGE
  // ============================================================

  return (
    <section
      className={
        showTabBar
          ? // Extra room at the bottom on phones so the tab bar doesn't cover the last card
            "mx-auto max-w-7xl px-4 pb-28 pt-20 sm:px-6 md:pb-20 lg:px-8"
          : "mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
      }
    >
      {showTabBar && (
        <DashboardNav
          mobileOnly
          isVendor={role === "VENDOR"}
          isOrganizer={role === "ORGANIZER"}
          isAdmin={role === "ADMIN"}
          pendingCount={pendingCount}
          unreadCount={unreadCount}
        />
      )}

      {/* ========================================================
          PAGE HEADER
      ======================================================== */}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[32px] font-extrabold leading-[1.1] tracking-tight md:text-5xl">
            {L.title}
          </h1>

          <p className="mt-2 text-[15px] text-muted-foreground md:text-lg">
            {L.subtitle(totalApproved)}
          </p>
        </div>

        {/* {!session?.user && (
          <Link href="/vendors/register">
            <Button size="lg">
              Register as a vendor
            </Button>
          </Link> */}
        {/* )} */}
      </div>

      {/* ========================================================
          SEARCH + FILTERS
      ======================================================== */}

      <div className="mt-6 md:mt-8">
        <VendorSearch
          q={q}
          category={category}
          location={location}
          date={date}
          minPrice={minPrice}
          maxPrice={maxPrice}
          guests={guests}
          type={type}
          sort={sort}
          filterCount={filterCount}
          locale={locale === "ms" ? "ms" : "en"}
        />
      </div>

      {/* ========================================================
          CATEGORIES (one row, scrolls sideways)
      ======================================================== */}

      <div className="mt-5 md:mt-7">
        <CategoryChips
          items={categories.map((cat) => ({
            // "All" is the filter's value; only its label is translated
            label: cat === "All" ? t.vendors.all : cat,
            href: hrefWith({ category: cat === "All" ? undefined : cat }),
            active: category === cat || (!category && cat === "All"),
          }))}
        />
      </div>

      {/* ========================================================
          ACTIVE FILTERS · RESULT COUNT · SORT
      ======================================================== */}

      <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4 md:mt-7 md:flex-row md:items-center md:justify-between md:gap-4 md:pt-5">
        {activeFilters.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 hidden text-sm text-muted-foreground md:inline">{L.filteringBy}</span>
            {activeFilters.map((f) => (
              <Link
                key={f.key}
                href={f.href}
                aria-label={L.remove(f.label)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#F3C7A8] bg-[#FDF1E8] pl-3.5 pr-2.5 text-sm font-semibold text-[#9A3B0E] transition-colors hover:bg-[#FBE4D3]"
              >
                {f.label}
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ))}
            <Link
              href={category && category !== "All" ? `/vendors?category=${encodeURIComponent(category)}` : "/vendors"}
              className="ml-1 text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              {L.clearAll}
            </Link>
          </div>
        ) : (
          <span className="hidden md:block" />
        )}

        <div className="flex items-center justify-between gap-4 md:justify-end">
          <span className="text-sm text-muted-foreground md:text-[15px]">
            <b className="font-semibold text-foreground">{shownVendors.length.toLocaleString()}</b>{" "}
            {L.vendorsWord(shownVendors.length)}
          </span>
          <SortSelect
            sort={sort}
            labels={{ sortBy: L.sortBy, default: L.sortDefault, low: L.priceLow, high: L.priceHigh }}
          />
        </div>
      </div>

      {/* ========================================================
          VENDOR LIST
      ======================================================== */}

      {shownVendors.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-muted-foreground">
            {t.vendors.noVendors}
          </p>
        </div>
      ) : (
        // Phones: 2 columns, 10 at a time with "Load more". Desktop: 3 columns, all of them.
        // The key resets back to 10 whenever the search or filters change.
        <LoadMoreGrid
          key={JSON.stringify({ category, q, minPrice, maxPrice, location, date, guests, type, sort })}
          pageSize={10}
          className="mt-8 grid grid-cols-2 gap-3 md:mt-10 md:grid-cols-3 md:gap-6"
        >
          {shownVendors
            .map((vendor) => {
              // ==================================================
              // MINIMUM SERVICE PRICE
              // ==================================================

              const minPrice =
                vendor.services.length > 0
                  ? Math.min(
                      ...vendor.services.map(
                        (service) => service.basePrice
                      )
                    )
                  : null;

              // ==================================================
              // RATING (worked out from the vendor's reviews)
              // ==================================================

              const reviewCount = vendor.reviews.length;
              const avgRating =
                reviewCount > 0
                  ? vendor.reviews.reduce((sum, r) => sum + Number(r.rating), 0) / reviewCount
                  : null;

              return (
                <article
                  key={vendor.id}
                  className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md"
                  style={{ position: "relative" }}
                >
                  {/* Makes the whole card clickable without putting the
                      save button inside the link */}
                  <Link
                    href={`/vendors/${vendor.id}`}
                    aria-label={t.vendors.viewVendor(vendor.businessName)}
                    className="absolute inset-0"
                    style={{ position: "absolute", inset: 0, zIndex: 0 }}
                  />

                  {/* ==========================================
                      IMAGE
                  ========================================== */}

                  {/* Phones: square photo (2 columns). Desktop: wide photo */}
                  <div className="relative aspect-square w-full overflow-hidden md:aspect-[16/10]">
                    {vendor.imageUrl ? (
                      <img
                        src={vendor.imageUrl}
                        alt={`${vendor.businessName} — ${vendor.category}`}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-muted">
                        <span className="text-xs text-muted-foreground md:text-sm">
                          {t.vendors.noImage}
                        </span>
                      </div>
                    )}

                    {/* Category (top right) */}
                    <div className="absolute right-2 top-2 max-w-[calc(100%-3.5rem)] md:right-4 md:top-4 md:max-w-none">
                      <Badge
                        variant="secondary"
                        className="block max-w-full truncate rounded-full bg-background/90 px-2 py-0.5 text-[11px] backdrop-blur md:px-3 md:py-1 md:text-xs"
                      >
                        {vendor.category}
                      </Badge>
                    </div>

                    {/* Save (phones: top left of the photo, so the name has room) */}
                    {canSave && (
                      <span
                        className="absolute left-2 top-2 md:hidden"
                        style={{ zIndex: 10 }}
                      >
                        <SaveVendorButton
                          vendorId={vendor.id}
                          initialSaved={savedVendorIds.has(vendor.id)}
                        />
                      </span>
                    )}
                  </div>

                  {/* ==========================================
                      CARD CONTENT
                  ========================================== */}

                  <div className="flex flex-1 flex-col p-3 md:p-6">
                    <div
                      className="flex items-center justify-between gap-3"
                      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}
                    >
                      <h3 className="min-w-0 truncate text-[15px] font-bold leading-snug md:text-xl">
                        {vendor.businessName}
                      </h3>
                      {canSave && (
                        // Desktop: next to the name. Sits above the card link so clicking it saves
                        <span className="hidden md:inline-flex" style={{ position: "relative", zIndex: 10, flexShrink: 0 }}>
                          <SaveVendorButton
                            vendorId={vendor.id}
                            initialSaved={savedVendorIds.has(vendor.id)}
                            className="border-0 bg-transparent shadow-none ring-0 backdrop-blur-none hover:bg-muted"
                          />
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground md:mt-2 md:text-sm">
                      <MapPin className="hidden size-4 shrink-0 md:block" aria-hidden="true" />
                      <span className="truncate">{vendor.location}</span>
                    </p>

                    {/* Desktop only: description cut to exactly 3 lines, so every card is the same height.
                        (md:line-clamp-3 shows it AND clamps it; "md:block" would undo the clamp.) */}
                    <p className="mt-4 hidden h-[4.5rem] overflow-hidden text-pretty leading-6 text-muted-foreground md:line-clamp-3">
                      {vendor.description || t.vendors.noDescription}
                    </p>

                    {/* Rating: always shown, "New" until the first review */}
                    {avgRating !== null ? (
                      <p
                        className="mt-1.5 flex items-center gap-1 text-sm md:mt-4"
                        aria-label={t.vendors.rated(avgRating.toFixed(1), reviewCount)}
                      >
                        <Star className="h-4 w-4 fill-[#F08A4B] text-[#F08A4B]" aria-hidden="true" />
                        <span className="font-semibold text-foreground">{avgRating.toFixed(1)}</span>
                        <span className="text-muted-foreground">({reviewCount.toLocaleString()})</span>
                      </p>
                    ) : (
                      <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground md:mt-4">
                        <Star className="h-4 w-4 text-muted-foreground/50" aria-hidden="true" />
                        {t.vendors.newNoReviews}
                      </p>
                    )}

                    {/* Price */}
                    {minPrice !== null && (
                      <p className="mt-1 text-xs font-medium md:mt-2 md:text-sm">
                        <span className="text-muted-foreground md:text-foreground">{t.vendors.from} </span>
                        <span className="text-primary">RM {minPrice.toLocaleString()}</span>
                      </p>
                    )}

                    {/* Desktop: full-width button */}
                    <div className="hidden md:block">
                      <div
                        className={buttonVariants({
                          variant: "outline",
                          size: "lg",
                          className: "mt-6 w-full",
                        })}
                      >
                        {t.vendors.viewProfile}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
        </LoadMoreGrid>
      )}
    </section>
  );
}

/* ================================================================
   PAGE TEXT (English / Bahasa Melayu)
================================================================ */

const PAGE_TEXT = {
  en: {
    title: "Find your vendors",
    subtitle: (n: number) =>
      `${n.toLocaleString()} approved vendor${n === 1 ? "" : "s"} across Malaysia: photographers, caterers, venues and more.`,
    filteringBy: "Filtering by",
    remove: (label: string) => `Remove filter: ${label}`,
    clearAll: "Clear all",
    from: "From",
    upTo: "Up to",
    guests: (n: string) => `${n} guests`,
    vendorsWord: (n: number) => (n === 1 ? "vendor" : "vendors"),
    sortBy: "Sort:",
    sortDefault: "Default",
    priceLow: "Price: low to high",
    priceHigh: "Price: high to low",
  },
  ms: {
    title: "Cari vendor anda",
    subtitle: (n: number) =>
      `${n.toLocaleString()} vendor yang diluluskan di seluruh Malaysia: jurugambar, katerer, dewan dan banyak lagi.`,
    filteringBy: "Ditapis mengikut",
    remove: (label: string) => `Buang penapis: ${label}`,
    clearAll: "Kosongkan semua",
    from: "Dari",
    upTo: "Sehingga",
    guests: (n: string) => `${n} tetamu`,
    vendorsWord: () => "vendor",
    sortBy: "Susun:",
    sortDefault: "Lalai",
    priceLow: "Harga: rendah ke tinggi",
    priceHigh: "Harga: tinggi ke rendah",
  },
};

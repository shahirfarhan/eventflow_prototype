"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Home,
  Info,
  Loader2,
  LockKeyhole,
  MapPin,
  Minus,
  Pencil,
  Plus,
  Sparkles,
  Sun,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import BookingDatePicker from "./booking-date-picker";
import {
  checkBookingLimits,
  checkGuestCapacity,
  guestCapacityLabel,
  earliestDateKey,
  leadTimeText,
  paymentDueKey,
  orderRange,
  orderRangeLabel,
  orderUnit,
} from "@/lib/service-limits";
import MalaysiaPlaceAutocomplete from "@/components/address-autocomplete";
import { parseAddOns } from "@/lib/add-ons";
import { depositFor, roundRM } from "@/lib/deposit";
import { apiFetch, errorMessage } from "@/lib/api-fetch";
import { useOnce } from "@/lib/use-once";

interface BookingFormProps {
  vendor: any;
  selectedService: any;
  userEvents: any[];
}

const STEPS = [
  { title: "Pick your event", short: "Event" },
  { title: "When & where", short: "When" },
  { title: "Details for the vendor", short: "Details" },
  { title: "Review & send", short: "Review" },
] as const;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * iPhone Safari gives <input type="time"> its own minimum width and ignores ours,
 * so two side by side overflow and overlap. Turning off its native look fixes that.
 */
const timeInputStyle: React.CSSProperties = {
  WebkitAppearance: "none",
  appearance: "none",
  display: "block",
  width: "100%",
  minWidth: 0,
  maxWidth: "100%",
  boxSizing: "border-box",
  paddingRight: 8,
};

const rm = (v: number) => `RM ${Number(v || 0).toLocaleString("en-MY")}`;

const PRICE_UNIT: Record<string, string> = {
  FIXED: "",
  PER_HOUR: " / hour",
  PER_PAX: " / guest",
  PER_DAY: " / day",
  CUSTOM: "",
};

function hoursBetween(start: string, end: string) {
  if (!TIME_RE.test(start) || !TIME_RE.test(end)) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const mins = eh * 60 + em - (sh * 60 + sm);
  return mins > 0 ? mins / 60 : null;
}

function shortDate(d: string | Date | null | undefined) {
  if (!d) return null;
  const date = new Date(d);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** "2027-04-29" in Malaysia time, so "today" is the same day wherever the server or phone is */
const dayKeyMY = (d: string | Date) =>
  new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });

/** True if the event's date is before today: it can't be booked any more */
function isPastEvent(ev: { date?: string | Date | null }) {
  if (!ev?.date) return false;
  return dayKeyMY(ev.date) < dayKeyMY(new Date());
}

/* Small pieces ------------------------------------------------------------ */

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/80">
      {children}
    </div>
  );
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="text-sm text-red-500">{msg}</p> : null;
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card shadow-sm" style={{ padding: 20, minWidth: 0, maxWidth: "100%", boxSizing: "border-box" }}>
      {children}
    </div>
  );
}

/** Two equal choice buttons (Indoor / Outdoor etc.) */
function Choice({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-12 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-border bg-background text-foreground hover:bg-accent"
      }`}
    >
      <Icon className="h-4 w-4" />
      {label}
      {active && <Check className="ml-auto h-4 w-4" />}
    </button>
  );
}

/* Main form --------------------------------------------------------------- */

export default function BookingForm({ vendor, selectedService, userEvents }: BookingFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const [step, setStep] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const once = useOnce();

  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [location, setLocation] = useState("");
  const [venueType, setVenueType] = useState<"" | "INDOOR" | "OUTDOOR">("");
  const [venueAccess, setVenueAccess] = useState<"" | "PUBLIC" | "PRIVATE">("");
  const [minAge, setMinAge] = useState<number | string>(18);
  const [maxAge, setMaxAge] = useState<number | string>(60);
  const [budgetMin, setBudgetMin] = useState<number | string>("");
  const [budgetMax, setBudgetMax] = useState<number | string>("");
  const [startTime, setStartTime] = useState<string>("10:00");
  const [endTime, setEndTime] = useState<string>("");
  const [guests, setGuests] = useState<number | string>("");

  /* ---------- The service's order limits ---------- */
  const unit = orderUnit(selectedService?.pricingModel); // guests / hours / days / units / null
  const range = orderRange(selectedService ?? {});
  const rangeText = orderRangeLabel(selectedService ?? {});
  // Guest limit for services not charged per guest (e.g. a photo booth for up to 200 guests)
  const capacityText = guestCapacityLabel(selectedService ?? {});
  const leadDays: number = Number(selectedService?.leadTimeDays) || 0;
  // How long before the event this vendor wants to be paid (0 = no deadline)
  const payDays: number = Number(selectedService?.paymentDueDays) || 0;
  // Deposit set by the vendor on this service (0 = none)
  const depositPct: number = Number(selectedService?.depositPercent) || 0;
  const depositDays: number = Number(selectedService?.depositDueDays) || 3;
  // Fixed-price services with limits (e.g. 2–10 air coolers) and per-day services ask "how many?"
  const askQuantity = unit === "days" || (unit === "units" && (range.min != null || range.max != null));
  const [quantity, setQuantity] = useState<number | string>(() => (askQuantity ? range.min ?? 1 : ""));
  const qty = askQuantity && quantity !== "" && Number(quantity) > 0 ? Number(quantity) : null;
  const [notes, setNotes] = useState("");

  /* ---------- What's included (set by the vendor on the service) ---------- */
  const included: string[] = Array.isArray(selectedService?.includedItems)
    ? selectedService.includedItems.filter((x: unknown) => typeof x === "string" && x.trim())
    : [];
  const [showIncluded, setShowIncluded] = useState(false);

  /* ---------- Add-ons (optional extras set by the vendor) ---------- */
  const addOns = parseAddOns(selectedService?.addOns);
  const [addOnIds, setAddOnIds] = useState<string[]>([]);
  const chosenAddOns = addOns.filter((a) => addOnIds.includes(a.id));
  const addOnTotal = chosenAddOns.reduce((sum, a) => sum + a.price, 0);
  const toggleAddOn = (id: string) =>
    setAddOnIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const [reviewDate, setReviewDate] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const selectedEvent = userEvents.find((event) => event.id === selectedEventId);

  // Upcoming events first (soonest first), past events after them, greyed out
  const sortedEvents = [...userEvents].sort((a, b) => {
    const pa = isPastEvent(a) ? 1 : 0;
    const pb = isPastEvent(b) ? 1 : 0;
    if (pa !== pb) return pa - pb;
    const ta = new Date(a.date).getTime();
    const tb = new Date(b.date).getTime();
    return pa ? tb - ta : ta - tb; // past ones: most recent first
  });
  const upcomingCount = userEvents.filter((ev) => !isPastEvent(ev)).length;

  /* ---------- Price (updates live) ---------- */
  const basePrice = Number(selectedService?.basePrice ?? 0);
  const model: string = selectedService?.pricingModel ?? "FIXED";
  const hours = hoursBetween(startTime, endTime);

  // Price of the service itself (add-ons are added below)
  let serviceAmount: number | null = null;
  let priceNote = "";
  if (model === "PER_PAX") {
    serviceAmount = guests !== "" && Number(guests) > 0 ? basePrice * Number(guests) : null;
    priceNote = serviceAmount !== null ? `${rm(basePrice)} × ${Number(guests).toLocaleString()} guests` : "Add your guest count";
  } else if (model === "PER_HOUR") {
    serviceAmount = hours ? Math.round(basePrice * hours) : null;
    priceNote = hours ? `${rm(basePrice)} × ${hours % 1 ? hours.toFixed(1) : hours} hours` : "Add an end time";
  } else if (askQuantity) {
    // Units or days: price × how many
    serviceAmount = qty ? basePrice * qty : null;
    priceNote = qty
      ? `${rm(basePrice)} × ${qty} ${unit === "days" ? (qty === 1 ? "day" : "days") : qty === 1 ? "unit" : "units"}`
      : unit === "days"
        ? "Add the number of days"
        : "Add how many you need";
  } else {
    serviceAmount = basePrice;
    priceNote = model === "CUSTOM" ? "Starting price, vendor will confirm" : model === "PER_DAY" ? "Per day" : "Fixed price";
  }
  // Total = service + any add-ons picked (null until the service amount is known)
  const totalAmount: number | null = serviceAmount !== null ? serviceAmount + addOnTotal : null;
  const shownTotal = totalAmount ?? basePrice;
  const depositAmt = depositPct ? depositFor(shownTotal, depositPct) : 0;
  const balanceAmt = roundRM(Math.max(0, shownTotal - depositAmt));

  const applyEventToForm = (ev: any) => {
    if (!ev) return;
    if (ev.location !== undefined && ev.location !== null) setLocation(String(ev.location));
    if (typeof ev.startTime === "string") setStartTime(ev.startTime);
    if (typeof ev.endTime === "string") setEndTime(ev.endTime);
    if (ev.venueType === "INDOOR" || ev.venueType === "OUTDOOR") setVenueType(ev.venueType);
    else setVenueType("");
    if (ev.venueAccess === "PUBLIC" || ev.venueAccess === "PRIVATE") setVenueAccess(ev.venueAccess);
    else setVenueAccess("");
    if (ev.minAge !== undefined && ev.minAge !== null) setMinAge(Number(ev.minAge));
    if (ev.maxAge !== undefined && ev.maxAge !== null) setMaxAge(Number(ev.maxAge));
    if (ev.budgetMin !== undefined && ev.budgetMin !== null) setBudgetMin(Number(ev.budgetMin));
    else setBudgetMin("");
    if (ev.budgetMax !== undefined && ev.budgetMax !== null) setBudgetMax(Number(ev.budgetMax));
    else setBudgetMax("");
    if (ev.headcount !== undefined && ev.headcount !== null) setGuests(Number(ev.headcount));
    else setGuests("");
  };

  const ageMinPct = Math.min(100, Math.max(0, Number(minAge) || 0));
  const ageMaxPct = maxAge === "" ? 100 : Math.min(100, Math.max(0, Number(maxAge) || 0));

  /** The date picker keeps its own value in a field named "date" */
  const readDate = () => {
    const el = formRef.current?.elements.namedItem("date") as HTMLInputElement | null;
    return el?.value || null;
  };

  /* ---------- Validation, per step ---------- */
  const validateStep = (s: number) => {
    const e: Record<string, string> = {};

    if (s === 0) {
      if (!selectedEventId) e.eventId = "Choose the event this booking is for";
      else if (selectedEvent && isPastEvent(selectedEvent)) {
        e.eventId = "This event has already passed. Choose an upcoming event or create a new one.";
      }
    }

    if (s === 1) {
      if (!readDate()) e.date = "Please choose a date";
      if (!startTime) e.startTime = "Please select a start time";
      else if (!TIME_RE.test(startTime)) e.startTime = "Invalid time format";
      if (endTime && !TIME_RE.test(endTime)) e.endTime = "Invalid time format";
      if (startTime && endTime && endTime <= startTime) e.endTime = "End time must be after start time";

      // Vendor needs notice
      const d = readDate();
      if (d && leadDays > 0 && d < earliestDateKey(leadDays)) {
        e.date = `This vendor needs to be booked at least ${leadTimeText(leadDays)} ahead. Please choose a later date.`;
      }
      // Hourly services: booked hours must be within the vendor's min/max
      if (unit === "hours" && !e.endTime) {
        const err = checkBookingLimits({ ...selectedService, leadTimeDays: null }, { startTime, endTime: endTime || null });
        if (err) e.endTime = err;
      }
    }

    if (s === 2) {
      const bMin = budgetMin === "" ? null : Number(budgetMin);
      const bMax = budgetMax === "" ? null : Number(budgetMax);
      const aMin = minAge === "" ? null : Number(minAge);
      const aMax = maxAge === "" ? null : Number(maxAge);
      if (bMin !== null && (isNaN(bMin) || bMin < 0)) e.budgetMin = "Min budget must be ≥ 0";
      if (bMax !== null && (isNaN(bMax) || bMax < 0)) e.budgetMax = "Max budget must be ≥ 0";
      if (bMin !== null && bMax !== null && bMax < bMin) e.budgetMax = "Max budget must be ≥ min budget";
      if (aMin !== null && (isNaN(aMin) || !Number.isInteger(aMin) || aMin < 0 || aMin > 100)) e.minAge = "Min age must be 0–100";
      if (aMax !== null && (isNaN(aMax) || !Number.isInteger(aMax) || aMax < 0 || aMax > 100)) e.maxAge = "Max age must be 0–100";
      if (aMin !== null && aMax !== null && aMax < aMin + 2) e.maxAge = "Max age must be at least 2 years greater than min age";
      if (model === "PER_PAX" && (guests === "" || Number(guests) < 1)) e.guests = "Add your guest count to work out the price";
      // Hourly / daily / fixed services can still have a guest limit
      if (!e.guests && unit !== "guests") {
        const capErr = checkGuestCapacity(selectedService ?? {}, guests === "" ? null : Number(guests));
        if (capErr) e.guests = capErr;
      }
      // Guests / units / days must be within the vendor's min/max
      if (!e.guests && (unit === "guests" || askQuantity)) {
        const err = checkBookingLimits(
          { ...selectedService, leadTimeDays: null },
          { guests: unit === "guests" && guests !== "" ? Number(guests) : null, quantity: qty },
        );
        if (err) e[unit === "guests" ? "guests" : "quantity"] = err;
      }
    }

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const goTo = (s: number) => {
    setStep(s);
    if (s === 3) setReviewDate(readDate());
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const next = () => {
    if (!validateStep(step)) {
      toast.error("Please fix the highlighted fields");
      return;
    }
    goTo(Math.min(step + 1, STEPS.length - 1));
  };

  const back = () => {
    setErrors({});
    goTo(Math.max(step - 1, 0));
  };

  /* ---------- Submit ---------- */
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    // Enter key on an earlier step just moves forward
    if (step < STEPS.length - 1) {
      next();
      return;
    }

    for (let s = 0; s < STEPS.length - 1; s++) {
      if (!validateStep(s)) {
        toast.error("Please fix the highlighted fields");
        goTo(s);
        return;
      }
    }

    const formData = new FormData(e.currentTarget);
    const aMin = minAge === "" ? null : Number(minAge);
    const aMax = maxAge === "" ? null : Number(maxAge);
    const bMin = budgetMin === "" ? null : Number(budgetMin);
    const bMax = budgetMax === "" ? null : Number(budgetMax);

    const data = {
      vendorId: vendor.id,
      serviceId: selectedService?.id,
      eventId: selectedEventId,
      date: formData.get("date"),
      time: startTime,
      startTime,
      endTime: endTime || undefined,
      location,
      guests: guests === "" ? null : String(guests),
      budgetMin: bMin,
      budgetMax: bMax,
      venueType: venueType || null,
      venueAccess: venueAccess || null,
      minAge: isNaN(aMin as number) ? null : aMin,
      maxAge: isNaN(aMax as number) ? null : aMax,
      notes,
      quantity: qty,
      addOnIds,
      price: totalAmount ?? selectedService?.basePrice,
    };

    // One request only, however many times Send is tapped. After it's sent the
    // form is replaced by the "Request sent!" screen, so it stays locked.
    await once(
      async () => {
        setIsLoading(true);
        try {
          // Shows the server's reason (e.g. "This vendor takes 50–300 guests.")
          await apiFetch("/api/bookings", { method: "POST", json: data });
          toast.success("Booking request sent!");
          setIsSuccess(true);
          router.refresh();
        } catch (err) {
          toast.error(errorMessage(err));
          setIsLoading(false);
          throw err; // unlock so they can try again
        }
      },
      { keepLockedOnSuccess: true },
    ).catch(() => undefined);
  };

  /* ---------- Sent ---------- */
  if (isSuccess) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card text-center shadow-sm" style={{ padding: "48px 24px" }}>
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
          <CheckCircle2 className="h-9 w-9" />
        </div>
        <h2 className="mt-5 text-2xl font-bold tracking-tight">Request sent!</h2>
        <p className="mx-auto mt-2 max-w-sm text-muted-foreground">
          {vendor.businessName} will review your request and confirm availability. You&apos;ll get a
          notification as soon as they reply.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild variant="outline" className="h-11 px-6">
            <Link href="/vendors">Browse more vendors</Link>
          </Button>
          <Button asChild className="h-11 px-6">
            <Link href="/dashboard/bookings">Go to my bookings</Link>
          </Button>
        </div>
      </div>
    );
  }

  // Built from props (not window), so the server and browser render the same link
  const returnTo = `/vendors/${vendor.id}/book${
    selectedService?.id ? `?serviceId=${encodeURIComponent(selectedService.id)}` : ""
  }`;
  const newEventHref = {
    pathname: "/dashboard/events/new",
    query: { returnTo },
  };

  const isLast = step === STEPS.length - 1;

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      className="mx-auto w-full max-w-2xl"
      // minWidth 0 + maxWidth 100% stop wide fields (time inputs, address box) pushing the form off screen
      style={{ minWidth: 0, maxWidth: "min(42rem, 100%)", boxSizing: "border-box" }}
    >
      <div ref={topRef} style={{ scrollMarginTop: 96 }} />
      <style>{`
        .booking-time::-webkit-date-and-time-value { text-align: left; }
        .booking-time::-webkit-datetime-edit { padding: 0; }
      `}</style>

      {/* ===== Vendor + service header ===== */}
      <div className="flex items-center gap-3" style={{ marginBottom: 20 }}>
        {vendor.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={vendor.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent text-lg font-bold text-muted-foreground">
            {String(vendor.businessName ?? "?").charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm text-muted-foreground">
            {vendor.businessName} · {vendor.category}
          </p>
          <p className="truncate text-lg font-bold tracking-tight">{selectedService?.name ?? "Booking request"}</p>
        </div>
      </div>

      {/* What's included: tap to open, visible on every step */}
      {included.length > 0 && (
        <div className="rounded-2xl border border-border bg-card" style={{ marginTop: -8, marginBottom: 20 }}>
          <button
            type="button"
            onClick={() => setShowIncluded((v) => !v)}
            aria-expanded={showIncluded}
            className="flex w-full items-center justify-between gap-3 text-left"
            style={{ padding: "12px 16px" }}
          >
            <span className="text-sm font-semibold text-foreground">
              What&apos;s included
              <span className="ml-1.5 font-normal text-muted-foreground">
                · {included.length} {included.length === 1 ? "item" : "items"}
              </span>
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-muted-foreground"
              style={{ transition: "transform .2s ease", transform: showIncluded ? "rotate(180deg)" : "none" }}
            />
          </button>
          {showIncluded && (
            <ul className="border-t border-border" style={{ padding: "10px 16px 14px", display: "grid", gap: 8 }}>
              {included.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-foreground">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                    <Check className="h-3 w-3" />
                  </span>
                  <span style={{ overflowWrap: "anywhere" }}>{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ===== Progress ===== */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${STEPS.length}, 1fr)`, gap: 6 }}>
          {STEPS.map((s, i) => (
            <button
              key={s.short}
              type="button"
              disabled={i > step}
              onClick={() => i < step && goTo(i)}
              className="text-left disabled:cursor-default"
            >
              <span
                className={`block h-1.5 rounded-full transition-colors ${i <= step ? "bg-primary" : "bg-muted"}`}
              />
              <span
                className={`mt-1.5 block text-xs font-medium ${
                  i === step ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                {s.short}
              </span>
            </button>
          ))}
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">
          <span className="mr-2 text-muted-foreground">{step + 1}.</span>
          {STEPS[step].title}
        </h1>
      </div>

      {/* Every step stays mounted (only hidden), so the date picker keeps its value */}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
        {/* ================= STEP 1 · EVENT ================= */}
        <div style={{ display: step === 0 ? "grid" : "none", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
          <p className="text-sm text-muted-foreground">
            The date, guests and venue fill in from your event, so you don&apos;t type them again.
            Vendors won&apos;t see your event name.
          </p>

          {sortedEvents.map((ev) => {
            const past = isPastEvent(ev);
            const active = ev.id === selectedEventId && !past;
            const meta = [
              shortDate(ev.date),
              ev.headcount ? `${Number(ev.headcount).toLocaleString()} guests` : null,
            ].filter(Boolean);
            return (
              <button
                key={ev.id}
                type="button"
                aria-pressed={active}
                // Past events can't be booked: greyed out and not clickable
                disabled={past}
                aria-disabled={past}
                onClick={() => {
                  if (past) return;
                  setSelectedEventId(ev.id);
                  applyEventToForm(ev);
                  setErrors((e) => ({ ...e, eventId: "" }));
                }}
                className={`flex w-full items-start gap-3 rounded-2xl border bg-card text-left shadow-sm transition-colors ${
                  past
                    ? "cursor-not-allowed border-border"
                    : active
                      ? "border-primary ring-2 ring-primary/20"
                      : "border-border hover:bg-accent/50"
                }`}
                style={{ padding: 16, ...(past ? { opacity: 0.5, filter: "grayscale(1)" } : {}) }}
              >
                <span
                  className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    active ? "bg-primary text-primary-foreground" : "bg-accent text-muted-foreground"
                  }`}
                >
                  {active ? <Check className="h-5 w-5" /> : <CalendarDays className="h-5 w-5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="block truncate font-semibold text-foreground">{ev.title}</span>
                    {past && (
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        Past event
                      </span>
                    )}
                  </span>
                  {meta.length > 0 && (
                    <span className="mt-0.5 block text-sm text-muted-foreground">{meta.join(" · ")}</span>
                  )}
                  {ev.location && (
                    <span className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{ev.location}</span>
                    </span>
                  )}
                </span>
              </button>
            );
          })}

          <Link
            href={newEventHref}
            className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-border text-left text-sm font-semibold text-foreground transition-colors hover:bg-accent/50"
            style={{ padding: 16 }}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Plus className="h-5 w-5" />
            </span>
            <span className="flex-1">
              Create a new event
              <span className="block text-xs font-normal text-muted-foreground">
                You&apos;ll be brought right back here
              </span>
            </span>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
          </Link>

          {upcomingCount === 0 && (
            <div className="flex gap-3 rounded-xl bg-muted/60 p-4 text-xs leading-relaxed text-muted-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p>
                {userEvents.length === 0
                  ? "You need at least one event to attach this booking to. Create one to continue."
                  : "All your events have already passed. Create a new event to book this vendor."}
              </p>
            </div>
          )}
          <FieldError msg={errors.eventId} />
        </div>

        {/* ================= STEP 2 · WHEN & WHERE ================= */}
        <div style={{ display: step === 1 ? "grid" : "none", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
          <Panel>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
              <SectionLabel>Date &amp; time</SectionLabel>
              {/* Remounts when the event changes, so the event's date is picked up */}
              <BookingDatePicker
                key={selectedEventId || "none"}
                vendorId={vendor.id}
                defaultDate={selectedEvent?.date}
                leadTimeDays={leadDays}
              />
              <FieldError msg={errors.date} />

              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, minWidth: 0 }}>
                  <Label className="text-sm font-medium">Start time</Label>
                  <div className="relative" style={{ minWidth: 0 }}>
                    <Clock className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      name="startTime"
                      type="time"
                      style={timeInputStyle}
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="booking-time h-11 w-full min-w-0 pl-10"
                    />
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, minWidth: 0 }}>
                  <Label className="text-sm font-medium">End time</Label>
                  <div className="relative" style={{ minWidth: 0 }}>
                    <Clock className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      name="endTime"
                      type="time"
                      style={timeInputStyle}
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="booking-time h-11 w-full min-w-0 pl-10"
                    />
                  </div>
                </div>
              </div>
              <FieldError msg={errors.startTime} />
              <FieldError msg={errors.endTime} />
            </div>
          </Panel>

          <Panel>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
              <SectionLabel>Venue</SectionLabel>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
                <Label className="text-sm font-medium">Venue location</Label>
                <MalaysiaPlaceAutocomplete value={location} onChange={setLocation} />
                <input type="hidden" name="location" value={location} />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
                <Label className="text-sm font-medium">Venue type</Label>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 10 }}>
                  <Choice
                    active={venueType === "INDOOR"}
                    onClick={() => setVenueType((p) => (p === "INDOOR" ? "" : "INDOOR"))}
                    icon={Home}
                    label="Indoor"
                  />
                  <Choice
                    active={venueType === "OUTDOOR"}
                    onClick={() => setVenueType((p) => (p === "OUTDOOR" ? "" : "OUTDOOR"))}
                    icon={Sun}
                    label="Outdoor"
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}>
                <Label className="text-sm font-medium">Venue access</Label>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 10 }}>
                  <Choice
                    active={venueAccess === "PRIVATE"}
                    onClick={() => setVenueAccess((p) => (p === "PRIVATE" ? "" : "PRIVATE"))}
                    icon={LockKeyhole}
                    label="Private"
                  />
                  <Choice
                    active={venueAccess === "PUBLIC"}
                    onClick={() => setVenueAccess((p) => (p === "PUBLIC" ? "" : "PUBLIC"))}
                    icon={Building2}
                    label="Public"
                  />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  <span className="font-medium">Private:</span> home, private estate, by-invite hall ·{" "}
                  <span className="font-medium">Public:</span> park, open space, ticketed / walk-in
                </p>
              </div>
            </div>
          </Panel>
        </div>

        {/* ================= STEP 3 · DETAILS ================= */}
        <div style={{ display: step === 2 ? "grid" : "none", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
          <Panel>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
              <div className="flex items-center justify-between gap-3">
                <SectionLabel>Guests</SectionLabel>
                {/* Only per-guest pricing needs a guest count; otherwise it just helps the vendor prepare */}
                {model !== "PER_PAX" && (
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    Optional
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium">Estimated guest count</p>
                  {model === "PER_PAX" ? (
                    <p className="text-xs text-muted-foreground">Priced at {rm(basePrice)} per guest</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Doesn&apos;t change the price. Helps the vendor prepare.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Fewer guests"
                    onClick={() => setGuests((g) => Math.max(1, (Number(g) || 0) - 10))}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border hover:bg-accent"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <Input
                    id="guests"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={guests}
                    onChange={(e) => setGuests(e.target.value === "" ? "" : e.target.valueAsNumber ?? e.target.value)}
                    placeholder="0"
                    className="h-10 text-center font-semibold"
                    style={{ width: 84 }}
                  />
                  <button
                    type="button"
                    aria-label="More guests"
                    onClick={() => setGuests((g) => (Number(g) || 0) + 10)}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground hover:opacity-90"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {unit === "guests" && rangeText && !errors.guests && (
                <p className="text-xs text-muted-foreground">This vendor takes {rangeText}.</p>
              )}
              {unit !== "guests" && capacityText && !errors.guests && (
                <p className="text-xs text-muted-foreground">This vendor can serve {capacityText}.</p>
              )}
              <FieldError msg={errors.guests} />

              {/* How many units / days (only for services that need it) */}
              {askQuantity && (
                <>
                  <div className="h-px w-full bg-border/70" />
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-medium">{unit === "days" ? "Number of days" : "How many?"}</p>
                      <p className="text-xs text-muted-foreground">
                        {rm(basePrice)} {unit === "days" ? "per day" : "each"}
                        {rangeText ? ` · ${rangeText}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Fewer"
                        onClick={() => setQuantity((q) => Math.max(1, (Number(q) || 0) - 1))}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-border hover:bg-accent"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        step={1}
                        value={quantity}
                        onChange={(e) =>
                          setQuantity(e.target.value === "" ? "" : e.target.valueAsNumber ?? e.target.value)
                        }
                        className="h-10 text-center font-semibold"
                        style={{ width: 72 }}
                      />
                      <button
                        type="button"
                        aria-label="More"
                        onClick={() => setQuantity((q) => (Number(q) || 0) + 1)}
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground hover:opacity-90"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <FieldError msg={errors.quantity} />
                </>
              )}

              <div className="h-px w-full bg-border/70" />

              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
                <div className="flex items-center justify-between">
                  <Label className="m-0 text-sm font-medium">
                    <Sparkles className="mr-1.5 inline h-4 w-4 -translate-y-[1px] text-primary/80" />
                    Age range
                  </Label>
                  <span className="rounded-full bg-muted/70 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                    {minAge === "" ? 0 : minAge} – {maxAge === "" ? 100 : maxAge} yrs
                  </span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "72px 1fr 72px", alignItems: "center", gap: 12 }}>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    className="h-10 text-center"
                    value={minAge}
                    onChange={(e) => setMinAge(e.target.value === "" ? "" : e.target.valueAsNumber ?? e.target.value)}
                  />
                  <div className="relative h-2.5 w-full rounded-full bg-muted">
                    <div
                      className="absolute top-0 h-2.5 rounded-full bg-gradient-to-r from-emerald-400 to-primary"
                      style={{ left: `${ageMinPct}%`, width: `${Math.max(0, ageMaxPct - ageMinPct)}%` }}
                    />
                  </div>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    className="h-10 text-center"
                    value={maxAge}
                    onChange={(e) => setMaxAge(e.target.value === "" ? "" : e.target.valueAsNumber ?? e.target.value)}
                  />
                </div>
                <FieldError msg={errors.minAge} />
                <FieldError msg={errors.maxAge} />
              </div>
            </div>
          </Panel>

          {/* ADD-ONS: optional extras, price updates as they're ticked */}
          {addOns.length > 0 && (
            <Panel>
              <div className="flex items-center justify-between gap-3" style={{ marginBottom: 4 }}>
                <p className="text-lg font-bold tracking-tight">Add-ons</p>
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                  Optional
                </span>
              </div>
              <div>
                {addOns.map((a, i) => {
                  const on = addOnIds.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggleAddOn(a.id)}
                      className={`flex w-full items-center gap-3 text-left ${i > 0 ? "border-t border-border" : ""}`}
                      style={{ padding: "14px 0" }}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 transition-colors ${
                          on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"
                        }`}
                      >
                        {on && <Check className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1 font-medium text-foreground" style={{ overflowWrap: "anywhere" }}>
                        {a.name}
                      </span>
                      <span className={`shrink-0 font-semibold ${on ? "text-foreground" : "text-muted-foreground"}`}>
                        +{rm(a.price)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Panel>
          )}

          <Panel>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
              <SectionLabel>Your budget (optional)</SectionLabel>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
                {[
                  { v: budgetMin, set: setBudgetMin, ph: "Minimum" },
                  { v: budgetMax, set: setBudgetMax, ph: "Maximum" },
                ].map((b) => (
                  <div key={b.ph} className="relative">
                    <span className="pointer-events-none absolute left-3 top-3 select-none text-sm font-medium text-muted-foreground">
                      RM
                    </span>
                    <Input
                      type="number"
                      min={0}
                      step={100}
                      placeholder={b.ph}
                      className="h-11 w-full min-w-0 pl-10"
                      value={b.v}
                      onChange={(e) => b.set(e.target.value === "" ? "" : e.target.valueAsNumber ?? e.target.value)}
                    />
                  </div>
                ))}
              </div>
              <FieldError msg={errors.budgetMin} />
              <FieldError msg={errors.budgetMax} />
            </div>
          </Panel>

          <Panel>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
              <SectionLabel>Note to the vendor</SectionLabel>
              <Textarea
                name="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Themes, must-haves, dietary needs, setup preferences, or any questions for the vendor."
                className="min-h-[130px] resize-y leading-relaxed"
              />
            </div>
          </Panel>
        </div>

        {/* ================= STEP 4 · REVIEW ================= */}
        <div style={{ display: step === 3 ? "grid" : "none", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
          <Panel>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
              {[
                {
                  step: 0,
                  icon: CalendarDays,
                  label: "Event",
                  value: selectedEvent?.title,
                },
                {
                  step: 1,
                  icon: Clock,
                  label: "When",
                  value: [shortDate(reviewDate), endTime ? `${startTime} – ${endTime}` : startTime]
                    .filter(Boolean)
                    .join(" · "),
                },
                {
                  step: 1,
                  icon: MapPin,
                  label: "Where",
                  value:
                    [
                      location,
                      venueType ? (venueType === "INDOOR" ? "Indoor" : "Outdoor") : null,
                      venueAccess ? (venueAccess === "PRIVATE" ? "Private" : "Public") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Not set",
                },
                {
                  step: 2,
                  icon: Users,
                  label: "Guests",
                  value: guests !== "" ? `${Number(guests).toLocaleString()} guests` : "Not set",
                },
                ...(chosenAddOns.length > 0
                  ? [
                      {
                        step: 2,
                        icon: Plus,
                        label: "Add-ons",
                        value: chosenAddOns.map((a) => a.name).join(", "),
                      },
                    ]
                  : []),
                ...(askQuantity
                  ? [
                      {
                        step: 2,
                        icon: Sparkles,
                        label: unit === "days" ? "Days" : "Quantity",
                        value: qty ? `${qty} ${unit === "days" ? (qty === 1 ? "day" : "days") : qty === 1 ? "unit" : "units"}` : "Not set",
                      },
                    ]
                  : []),
              ].map((row) => (
                <div key={row.label} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-muted-foreground">
                    <row.icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{row.label}</p>
                    <p className="font-medium text-foreground" style={{ overflowWrap: "anywhere" }}>
                      {row.value || "—"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goTo(row.step)}
                    aria-label={`Edit ${row.label.toLowerCase()}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {notes.trim() && (
                <div className="rounded-xl bg-muted/50 p-3 text-sm leading-relaxed text-foreground" style={{ whiteSpace: "pre-wrap" }}>
                  {notes.trim()}
                </div>
              )}
            </div>
          </Panel>

          <Panel>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
              <SectionLabel>Price</SectionLabel>
              <div className="flex justify-between gap-4 text-sm">
                <span className="min-w-0 text-muted-foreground">
                  {selectedService?.name}
                  {included.length > 0 && (
                    <span className="mt-0.5 block text-xs" style={{ overflowWrap: "anywhere" }}>
                      Includes: {included.join(" · ")}
                    </span>
                  )}
                </span>
                <span className="font-medium">
                  {rm(basePrice)}
                  {PRICE_UNIT[model] ?? ""}
                </span>
              </div>
              {(model === "PER_PAX" || model === "PER_HOUR" || askQuantity) && (
                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-muted-foreground">{priceNote}</span>
                  <span className="font-medium">{serviceAmount !== null ? rm(serviceAmount) : "—"}</span>
                </div>
              )}
              {chosenAddOns.map((a) => (
                <div key={a.id} className="flex justify-between gap-4 text-sm">
                  <span className="text-muted-foreground">+ {a.name}</span>
                  <span className="font-medium">{rm(a.price)}</span>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
                <span className="font-semibold">Estimated total</span>
                <span className="text-xl font-bold text-primary">{rm(shownTotal)}</span>
              </div>
              {depositPct > 0 && (
                <>
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">Deposit ({depositPct}%) · pay first</span>
                    <span className="font-semibold">{rm(depositAmt)}</span>
                  </div>
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">Remaining balance · pay later</span>
                    <span className="font-medium">{rm(balanceAmt)}</span>
                  </div>
                </>
              )}
            </div>
          </Panel>

          {/* PAYMENT PLAN with a deposit (set by the vendor on this service; not on the vendor page) */}
          {depositPct > 0 && (() => {
            const dueKey = reviewDate ? paymentDueKey(reviewDate, payDays) : null;
            const dueLabel = dueKey ? shortDate(`${dueKey}T12:00:00`) : null;
            const steps = [
              {
                title: `Deposit · ${depositPct}%`,
                amount: depositAmt,
                when: `Within ${depositDays} ${depositDays === 1 ? "day" : "days"} after ${vendor.businessName} accepts`,
              },
              {
                title: "Remaining balance",
                amount: balanceAmt,
                when: dueLabel
                  ? `By ${dueLabel} (${leadTimeText(payDays)} before the event)`
                  : "Before the event",
              },
            ];
            return (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 text-amber-950" style={{ padding: 16 }}>
                <p className="font-semibold">This vendor requires a {depositPct}% deposit</p>
                <p className="mt-0.5 text-sm text-amber-900">
                  You&apos;ll pay in two parts, both after {vendor.businessName} accepts your request.
                </p>
                <ol style={{ marginTop: 12, display: "grid", gap: 10 }}>
                  {steps.map((st, i) => (
                    <li key={st.title} className="flex items-start gap-3 rounded-xl bg-white/70" style={{ padding: 12 }}>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-white">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground">{st.title}</p>
                        <p className="text-xs text-muted-foreground">{st.when}</p>
                      </div>
                      <span className="shrink-0 font-bold text-foreground">{rm(st.amount)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            );
          })()}

          {/* PAYMENT DEADLINE without a deposit (set by the vendor on this service; not on the vendor page) */}
          {depositPct === 0 && payDays > 0 && (() => {
            const dueKey = reviewDate ? paymentDueKey(reviewDate, payDays) : null;
            const dueLabel = dueKey ? shortDate(`${dueKey}T12:00:00`) : null;
            const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
            const tight = dueKey === todayKey;
            return (
              <div
                className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 text-amber-950"
                style={{ padding: 16 }}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-amber-600">
                  <CalendarDays className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">
                    {dueLabel ? `Payment due by ${dueLabel}` : `Payment due ${leadTimeText(payDays)} before the event`}
                  </p>
                  <p className="mt-0.5 text-sm leading-relaxed text-amber-900">
                    {vendor.businessName} asks to be paid in full {leadTimeText(payDays)} before the event.
                    {tight
                      ? " Your event is close, so please pay as soon as they accept."
                      : " You'll pay after they accept your request."}
                  </p>
                </div>
              </div>
            );
          })()}

          <Panel>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
              <SectionLabel>What happens next</SectionLabel>
              {[
                `${vendor.businessName} reviews your request and confirms availability.`,
                depositPct > 0
                  ? `Once they accept, pay the ${depositPct}% deposit (${rm(depositAmt)}) within ${depositDays} ${depositDays === 1 ? "day" : "days"}, then the balance before the event. You pay by their payment QR and upload the receipt each time.`
                  : "Once they accept, you pay using their payment QR and upload your receipt.",
                "After the event, you and the vendor both mark the booking complete.",
              ].map((line, i) => (
                <div key={i} className="flex items-start gap-3 text-sm">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed text-foreground">{line}</span>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">Nothing is charged until the vendor accepts.</p>
            </div>
          </Panel>
        </div>
      </div>

      {/* ===== Sticky bottom bar: live total + navigation ===== */}
      <div
        className="border border-border bg-background/95 shadow-lg backdrop-blur"
        style={{
          position: "sticky",
          bottom: 12,
          zIndex: 20,
          marginTop: 24,
          borderRadius: 16,
          padding: "10px 12px",
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        {/* The price never shrinks or gets cut off; the buttons make room for it */}
        <div style={{ flex: "1 0 auto", minWidth: 0 }}>
          <p className="text-xs text-muted-foreground" style={{ whiteSpace: "nowrap" }}>
            Est. total
          </p>
          <p className="text-lg font-bold leading-tight" style={{ whiteSpace: "nowrap" }}>
            {rm(shownTotal)}
            {totalAmount === null && PRICE_UNIT[model] ? (
              <span className="text-sm font-medium text-muted-foreground">{PRICE_UNIT[model]}</span>
            ) : null}
          </p>
        </div>

        {step > 0 ? (
          <Button type="button" variant="outline" className="h-11 shrink-0 px-3" onClick={back} disabled={isLoading}>
            <ArrowLeft className="h-4 w-4" />
            <span className="sr-only sm:not-sr-only sm:ml-1">Back</span>
          </Button>
        ) : (
          <Button asChild type="button" variant="ghost" className="h-11 shrink-0 px-3">
            <Link href={`/vendors/${vendor.id}`}>Cancel</Link>
          </Button>
        )}

        {/* Separate keys = separate buttons. Without them React reuses the same
            button and turns it into "submit" mid-click, so clicking Review sent the form. */}
        {isLast ? (
          <Button key="submit" type="submit" className="h-11 shrink-0 px-4" disabled={isLoading || upcomingCount === 0}>
            {isLoading ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Sending…
              </>
            ) : (
              <>
                {/* Shorter label on phones so the price fits */}
                <span className="sm:hidden">Send request</span>
                <span className="hidden sm:inline">Send booking request</span>
              </>
            )}
          </Button>
        ) : (
          <Button key="next" type="button" className="h-11 shrink-0 px-4" onClick={next} disabled={step === 0 && upcomingCount === 0}>
            {step === STEPS.length - 2 ? "Review" : "Next"}
            <ArrowRight className="ml-1 h-4 w-4" />
          </Button>
        )}
      </div>
    </form>
  );
}
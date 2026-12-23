"use client";

import { useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ImagePlus, Loader2, Plus, Star, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LEAD_TIME_OPTIONS,
  PAYMENT_DUE_OPTIONS,
  leadTimeLabel,
  leadTimeOptionLabel,
  paymentDueOptionLabel,
  orderRangeLabel,
  orderUnit,
  guestCapacityLabel,
} from "@/lib/service-limits";
import { MAX_ADD_ONS, newAddOnId, type AddOn } from "@/lib/add-ons";
import { DEPOSIT_DUE_OPTIONS, DEPOSIT_PERCENT_OPTIONS } from "@/lib/deposit";
import { apiFetch, errorMessage } from "@/lib/api-fetch";
import { useOnce } from "@/lib/use-once";

const EVENT_CATEGORIES = [
  "Wedding",
  "Birthday",
  "Corporate",
  "Anniversary",
  "Engagement",
  "Graduation",
  "Baby Shower",
  "Private Party",
  "Festival",
  "Other",
];

const MALAYSIAN_STATES = [
  "Johor",
  "Kedah",
  "Kelantan",
  "Kuala Lumpur",
  "Labuan",
  "Melaka",
  "Negeri Sembilan",
  "Pahang",
  "Pulau Pinang",
  "Perak",
  "Perlis",
  "Putrajaya",
  "Sabah",
  "Sarawak",
  "Selangor",
  "Terengganu",
];

const PRICING_MODELS = [
  { value: "FIXED", label: "Fixed Price" },
  { value: "PER_HOUR", label: "Per Hour" },
  { value: "PER_PAX", label: "Per Guest (Pax)" },
  { value: "PER_DAY", label: "Per Day" },
  { value: "CUSTOM", label: "Custom / Quote" },
];

const MAX_PHOTOS = 8;
const MAX_FILE_MB = 5;

/** Uploads one image with your existing /api/upload route (same as the profile photos). */
async function uploadImage(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file");
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    throw new Error(`Images must be smaller than ${MAX_FILE_MB} MB`);
  }
  const form = new FormData();
  form.append("file", file);
  const json = await apiFetch("/api/upload", { method: "POST", body: form, timeoutMs: 60000 });
  if (!json?.url) throw new Error("Upload succeeded but no URL returned");
  return json.url as string;
}

/** The saved service, when editing. Leave it out to create a new one. */
export type EditableService = {
  id: string;
  name: string;
  description: string | null;
  basePrice: number;
  pricingModel: string;
  occasions: string | null;
  locationsCovered: string[];
  includedItems: string[];
  minGuests: number | null;
  maxGuests: number | null;
  /** Order limits for units / hours / days (per-guest services use min/maxGuests) */
  minOrder?: number | null;
  maxOrder?: number | null;
  /** Must be booked at least this many days ahead */
  leadTimeDays?: number | null;
  /** Planner must pay this many days before the event */
  paymentDueDays?: number | null;
  /** Deposit: % of the total, due within N days of accepting (empty = no deposit) */
  depositPercent?: number | null;
  depositDueDays?: number | null;
  /** Optional extras planners can add, e.g. "Drone footage" +RM 350 */
  addOns?: AddOn[] | null;
  /** Photo URLs in order; the first one is the cover */
  images?: string[];
};

export default function ServiceForm({ service }: { service?: EditableService }) {
  const router = useRouter();
  const isEditing = Boolean(service);

  const [isLoading, setIsLoading] = useState(false);
  const once = useOnce();

  // Everything starts from the saved values when editing, or empty when creating
  const [name, setName] = useState(service?.name ?? "");
  const [description, setDescription] = useState(service?.description ?? "");
  const [basePrice, setBasePrice] = useState(
    service ? String(service.basePrice ?? "") : ""
  );
  const [pricingModel, setPricingModel] = useState(service?.pricingModel || "FIXED");

  const [occasions, setOccasions] = useState<string[]>(
    (service?.occasions ?? "")
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean)
  );
  const [locationsCovered, setLocationsCovered] = useState<string[]>(
    service?.locationsCovered ?? []
  );
  const [includedItems, setIncludedItems] = useState<string[]>(
    service?.includedItems ?? []
  );
  const [includedInput, setIncludedInput] = useState("");

  const [minGuests, setMinGuests] = useState(
    service?.minGuests != null ? String(service.minGuests) : ""
  );
  const [maxGuests, setMaxGuests] = useState(
    service?.maxGuests != null ? String(service.maxGuests) : ""
  );
  // Guest capacity is optional for hourly / daily / fixed services
  const [capacityOn, setCapacityOn] = useState(
    service?.pricingModel !== "PER_PAX" && (service?.minGuests != null || service?.maxGuests != null)
  );

  /* ---------- Order limits ---------- */
  const [minOrder, setMinOrder] = useState(
    service?.minOrder != null ? String(service.minOrder) : ""
  );
  const [maxOrder, setMaxOrder] = useState(
    service?.maxOrder != null ? String(service.maxOrder) : ""
  );
  const [leadTimeDays, setLeadTimeDays] = useState(String(service?.leadTimeDays ?? 0));
  // Payment deadline: how long before the event planners must pay (shown on the booking form only)
  const [paymentDueDays, setPaymentDueDays] = useState(String(service?.paymentDueDays ?? 0));
  // Deposit (optional): part of the price up front, soon after the vendor accepts
  const [depositOn, setDepositOn] = useState(Boolean(service?.depositPercent));
  const [depositPercent, setDepositPercent] = useState(String(service?.depositPercent || 10));
  const [depositDueDays, setDepositDueDays] = useState(String(service?.depositDueDays || 3));
  const depositPercentOptions: number[] = Array.from(
    new Set<number>([...DEPOSIT_PERCENT_OPTIONS, Number(depositPercent) || 10])
  ).sort((a, b) => a - b);
  const depositDueOptions: number[] = Array.from(
    new Set<number>([...DEPOSIT_DUE_OPTIONS, Number(depositDueDays) || 3])
  ).sort((a, b) => a - b);
  const examplePrice = Number(basePrice) || 0;

  const paymentOptions: number[] = Array.from(
    new Set<number>([...PAYMENT_DUE_OPTIONS, Number(paymentDueDays) || 0])
  ).sort((a, b) => a - b);

  // What an "order" counts depends on how the service is priced
  const unit = orderUnit(pricingModel); // guests / hours / days / units / null (custom)
  const isPerGuest = pricingModel === "PER_PAX";
  // Per-guest services keep using the guest boxes, so there's only one pair to fill in
  const orderMin = isPerGuest ? minGuests : minOrder;
  const orderMax = isPerGuest ? maxGuests : maxOrder;
  const setOrderMin = isPerGuest ? setMinGuests : setMinOrder;
  const setOrderMax = isPerGuest ? setMaxGuests : setMaxOrder;
  // Same unit as the pricing model: Per Guest (Pax) → pax, Per Hour → hours, Per Day → days, Fixed → units
  const UNIT_TEXT: Record<string, string> = {
    PER_PAX: "pax",
    PER_HOUR: "hours",
    PER_DAY: "days",
    FIXED: "units",
  };
  const unitText = UNIT_TEXT[pricingModel] ?? "";
  const leadOptions: number[] = Array.from(
    new Set<number>([...LEAD_TIME_OPTIONS, Number(leadTimeDays) || 0])
  ).sort((a, b) => a - b);
  const limitsSummary = [
    orderRangeLabel({
      pricingModel,
      minGuests: minGuests ? Number(minGuests) : null,
      maxGuests: maxGuests ? Number(maxGuests) : null,
      minOrder: minOrder ? Number(minOrder) : null,
      maxOrder: maxOrder ? Number(maxOrder) : null,
    }),
    // Optional guest limit (hourly / daily / fixed services)
    capacityOn
      ? guestCapacityLabel({
          pricingModel,
          minGuests: minGuests ? Number(minGuests) : null,
          maxGuests: maxGuests ? Number(maxGuests) : null,
        })
      : null,
    leadTimeLabel(Number(leadTimeDays) || 0),
  ].filter(Boolean);

  /* ---------- Add-ons (optional extras with their own price) ---------- */
  type AddOnRow = { id: string; name: string; price: string };
  const [addOns, setAddOns] = useState<AddOnRow[]>(
    (Array.isArray(service?.addOns) ? service!.addOns : []).map((a) => ({
      id: a.id,
      name: a.name,
      price: String(a.price ?? ""),
    }))
  );
  const addAddOn = () =>
    setAddOns((list) =>
      list.length >= MAX_ADD_ONS ? list : [...list, { id: newAddOnId(), name: "", price: "" }]
    );
  const updateAddOn = (id: string, field: "name" | "price", value: string) =>
    setAddOns((list) => list.map((a) => (a.id === id ? { ...a, [field]: value } : a)));
  const removeAddOn = (id: string) => setAddOns((list) => list.filter((a) => a.id !== id));
  const filledAddOns = addOns.filter((a) => a.name.trim() || a.price !== "");

  /* ---------- Photos (max 8, first = cover) ---------- */

  const [photos, setPhotos] = useState<string[]>((service?.images ?? []).slice(0, MAX_PHOTOS));
  const [uploading, setUploading] = useState(0);
  const photoInput = useRef<HTMLInputElement>(null);

  async function onPhotosChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const files: File[] = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    const room = MAX_PHOTOS - photos.length - uploading;
    if (room <= 0) {
      toast.error(`You can add up to ${MAX_PHOTOS} photos`);
      return;
    }
    const batch = files.slice(0, room);
    if (files.length > room) toast.message(`Only the first ${room} photo(s) were added`);

    setUploading((n) => n + batch.length);
    for (const file of batch) {
      try {
        const url = await uploadImage(file);
        setPhotos((current) =>
          current.length >= MAX_PHOTOS || current.includes(url) ? current : [...current, url]
        );
      } catch (err) {
        toast.error(`${file.name}: ${errorMessage(err)}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  const removePhoto = (index: number) =>
    setPhotos((current) => current.filter((_, i) => i !== index));

  const movePhoto = (index: number, dir: -1 | 1) =>
    setPhotos((current) => {
      const target = index + dir;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const makeCover = (index: number) =>
    setPhotos((current) => {
      const next = [...current];
      const [picked] = next.splice(index, 1);
      return [picked, ...next];
    });

  /** Saves the photo list for a service (replaces whatever was there). */
  async function savePhotos(serviceId: string) {
    try {
      await apiFetch(`/api/vendor/services/${serviceId}/images`, { method: "PUT", json: { urls: photos } });
    } catch {
      throw new Error("Service saved, but the photos could not be saved");
    }
  }

  const toggleItem = (
    value: string,
    selected: string[],
    setter: (values: string[]) => void
  ) => {
    setter(
      selected.includes(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value]
    );
  };

  /**
   * Adds every line in the box as its own item, so vendors can paste a whole list.
   * Bullets / numbering at the start of a line ("-", "•", "1.", "2)") are removed.
   */
  const addIncludedItem = () => {
    const lines = includedInput
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, "").trim())
      .filter(Boolean);

    if (lines.length === 0) return;

    const existing = new Set(includedItems.map((i) => i.toLowerCase()));
    const toAdd: string[] = [];
    let skipped = 0;

    for (const line of lines) {
      const key = line.toLowerCase();
      if (existing.has(key)) {
        skipped++;
        continue;
      }
      existing.add(key);
      toAdd.push(line);
    }

    if (toAdd.length > 0) {
      setIncludedItems((prev) => [...prev, ...toAdd]);
    }

    if (skipped > 0) {
      toast.error(
        toAdd.length === 0
          ? lines.length === 1
            ? "This item has already been added."
            : "These items have already been added."
          : `Added ${toAdd.length}. Skipped ${skipped} already in the list.`
      );
    }

    setIncludedInput("");
  };

  const handleSubmit = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();

    if (!name.trim() || name.trim().length < 2) {
      toast.error("Service name must be at least 2 characters.");
      return;
    }

    if (occasions.length === 0) {
      toast.error("Please select at least one event category.");
      return;
    }

    if (
      minGuests &&
      maxGuests &&
      Number(maxGuests) < Number(minGuests)
    ) {
      toast.error("Maximum guests must be greater than minimum guests.");
      return;
    }

    if (!isPerGuest && unit && minOrder && maxOrder && Number(maxOrder) < Number(minOrder)) {
      toast.error("Maximum order must be greater than minimum order.");
      return;
    }

    for (const a of filledAddOns) {
      if (!a.name.trim()) {
        toast.error("Every add-on needs a name.");
        return;
      }
      if (a.price === "" || Number(a.price) < 0 || Number.isNaN(Number(a.price))) {
        toast.error(`Enter a price for "${a.name.trim()}".`);
        return;
      }
    }

    // One save at a time; stays locked after success while it goes back to My Services,
    // so a second tap can't create the same service twice
    await once(async () => {
    setIsLoading(true);

    try {
      // Same API the old edit dialog used: PUT to update, POST to create
      const saved = await apiFetch(
        isEditing ? `/api/vendor/services/${service!.id}` : "/api/vendor/services",
        {
        method: isEditing ? "PUT" : "POST",
        json: {
          name: name.trim(),
          description,
          basePrice: Number(basePrice || 0),
          pricingModel,
          occasions: occasions.join(", "),
          locationsCovered,
          includedItems,
          // Per-guest: the order limit. Otherwise: the optional guest capacity (off = no limit)
          minGuests: (isPerGuest || capacityOn) && minGuests ? Number(minGuests) : null,
          maxGuests: (isPerGuest || capacityOn) && maxGuests ? Number(maxGuests) : null,
          // Units / hours / days limits (not used for per-guest or custom-quote services)
          minOrder: !isPerGuest && unit && minOrder ? Number(minOrder) : null,
          maxOrder: !isPerGuest && unit && maxOrder ? Number(maxOrder) : null,
          leadTimeDays: Number(leadTimeDays) || null,
          paymentDueDays: Number(paymentDueDays) || null,
          depositPercent: depositOn ? Number(depositPercent) : null,
          depositDueDays: depositOn ? Number(depositDueDays) : null,
          addOns: filledAddOns.map((a) => ({ id: a.id, name: a.name.trim(), price: Number(a.price) })),
        },
        }
      );

      // Then save the photos against the service (new services: use the id the API returns)
      const serviceId: string | undefined =
        service?.id ?? saved?.id ?? saved?.service?.id;

      if (serviceId) {
        await savePhotos(serviceId);
      } else if (photos.length > 0) {
        toast.message("Service created. Open it with Edit to add your photos.");
      }

      toast.success(isEditing ? "Service updated." : "Service created successfully.");

      router.push("/dashboard/services");
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      setIsLoading(false);
      throw error; // unlock so they can fix it and save again
    }
    }, { keepLockedOnSuccess: true }).catch(() => undefined);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="grid grid-cols-1 gap-8 lg:grid-cols-3"
    >
      {/* Main form */}
      <div className="min-w-0 space-y-6 lg:col-span-2">
        <div className="space-y-2">
          <Button
            type="button"
            variant="ghost"
            asChild
            className="-ml-4"
          >
            <Link href="/dashboard/services">
              ← Back to Services
            </Link>
          </Button>

          <h1 className="font-display text-3xl font-extrabold tracking-tight">
            {isEditing ? "Edit service" : "Add new service"}
          </h1>

          <p className="text-muted-foreground">
            {isEditing
              ? "Update the details planners see for this service."
              : "Create a service listing for event organizers."}
          </p>
        </div>

        {/* Basic information */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              Basic Information
            </CardTitle>
            <CardDescription>
              Tell organizers what service you offer.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="space-y-3">
              <Label htmlFor="name">Service Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Wedding Photography"
                required
                minLength={2}
                className="h-11"
              />
            </div>

            <div className="space-y-3">
              <Label>Suitable For</Label>

              <div className="flex flex-wrap gap-2">
                {EVENT_CATEGORIES.map((occasion) => (
                  <Button
                    key={occasion}
                    type="button"
                    variant={
                      occasions.includes(occasion)
                        ? "default"
                        : "outline"
                    }
                    onClick={() =>
                      toggleItem(
                        occasion,
                        occasions,
                        setOccasions
                      )
                    }
                    className="rounded-full"
                  >
                    {occasion}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your service..."
                rows={5}
              />
            </div>
          </CardContent>
        </Card>

        {/* Photos */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="text-lg">Photos</CardTitle>
                <CardDescription>
                  Add up to {MAX_PHOTOS} photos. The first one is the cover planners see first.
                  Listings with 3 or more photos get far more bookings.
                </CardDescription>
              </div>
              <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-bold text-muted-foreground">
                {photos.length}/{MAX_PHOTOS}
              </span>
            </div>
          </CardHeader>

          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {photos.map((url, i) => (
                <div
                  key={url}
                  className={
                    "relative aspect-square overflow-hidden rounded-xl " +
                    (i === 0 ? "ring-2 ring-brand ring-offset-2 ring-offset-card" : "border border-border")
                  }
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />

                  <span
                    className={
                      "absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold " +
                      (i === 0 ? "bg-brand text-brand-foreground" : "bg-black/60 text-white")
                    }
                  >
                    {i === 0 ? "Cover" : i + 1}
                  </span>

                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    aria-label="Remove photo"
                    className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/75"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>

                  {/* Move left · make cover · move right */}
                  <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => movePhoto(i, -1)}
                      disabled={i === 0}
                      aria-label="Move left"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    {i !== 0 && (
                      <button
                        type="button"
                        onClick={() => makeCover(i)}
                        className="inline-flex h-7 items-center gap-1 rounded-full bg-black/60 px-2 text-[11px] font-semibold text-white"
                      >
                        <Star className="h-3 w-3" />
                        Cover
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => movePhoto(i, 1)}
                      disabled={i === photos.length - 1}
                      aria-label="Move right"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}

              {Array.from({ length: uploading }).map((_, i) => (
                <div
                  key={`uploading-${i}`}
                  className="flex aspect-square items-center justify-center rounded-xl border border-border bg-muted/40"
                >
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ))}

              {photos.length + uploading < MAX_PHOTOS && (
                <button
                  type="button"
                  onClick={() => photoInput.current?.click()}
                  className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <ImagePlus className="h-6 w-6" />
                  {photos.length === 0 ? "Add photos" : "Add more"}
                </button>
              )}
            </div>

            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={onPhotosChosen}
            />
          </CardContent>
        </Card>

        {/* Pricing */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Pricing</CardTitle>
            <CardDescription>
              Choose how your service is priced.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="space-y-3">
              <Label>Pricing Model</Label>

              <Select
                value={pricingModel}
                onValueChange={setPricingModel}
              >
                <SelectTrigger className="h-11">
                  <SelectValue placeholder="Select pricing model" />
                </SelectTrigger>

                <SelectContent>
                  {PRICING_MODELS.map((model) => (
                    <SelectItem
                      key={model.value}
                      value={model.value}
                    >
                      {model.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3">
              <Label htmlFor="basePrice">
                Base Price (RM)
              </Label>

              <Input
                id="basePrice"
                type="number"
                min={0}
                step="0.01"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                placeholder="e.g. 250"
                className="h-11"
                required
              />

              <p className="text-xs text-muted-foreground">
                {pricingModel === "FIXED"
                  ? "Enter the total fixed price."
                  : pricingModel === "PER_HOUR"
                    ? "Enter the price per hour."
                    : pricingModel === "PER_PAX"
                      ? "Enter the price per guest."
                      : pricingModel === "PER_DAY"
                        ? "Enter the price per day."
                        : "Enter a starting price for custom quotations."}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Locations */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              Locations Covered
            </CardTitle>
            <CardDescription>
              Select all Malaysian states and federal territories
              where you provide your service.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {MALAYSIAN_STATES.map((state) => (
                <label
                  key={state}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm hover:bg-muted/50"
                >
                  <input
                    type="checkbox"
                    checked={locationsCovered.includes(state)}
                    onChange={() =>
                      toggleItem(
                        state,
                        locationsCovered,
                        setLocationsCovered
                      )
                    }
                    className="h-4 w-4 accent-primary"
                  />
                  {state}
                </label>
              ))}
            </div>

            {locationsCovered.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {locationsCovered.map((state) => (
                  <Badge key={state} variant="secondary">
                    {state}
                  </Badge>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Package details */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              Package &amp; Ordering
            </CardTitle>
            <CardDescription>
              What planners get, and any limits on how they can book.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="space-y-3">
              <Label>What's Included?</Label>

              <div className="flex items-start gap-2">
                <Textarea
                  value={includedInput}
                  onChange={(e) => setIncludedInput(e.target.value)}
                  placeholder={"One item per line, e.g.\n4 hours of photography\n200 edited photos\nOnline gallery"}
                  rows={Math.min(Math.max(includedInput.split("\n").length, 3), 10)}
                  onKeyDown={(e) => {
                    // Enter adds the items; Shift+Enter starts a new line
                    // (skip while typing with an input method, e.g. Chinese/Japanese)
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addIncludedItem();
                    }
                  }}
                  className="min-w-0 flex-1"
                />

                <Button
                  type="button"
                  variant="outline"
                  onClick={addIncludedItem}
                  className="shrink-0"
                >
                  {(() => {
                    const n = includedInput.split("\n").filter((l) => l.trim()).length;
                    return n > 1 ? `Add ${n}` : "Add";
                  })()}
                </Button>
              </div>

              <p className="text-xs text-muted-foreground">
                Paste or type a list with one item per line. Press Enter to add them all,
                or Shift+Enter for a new line.
              </p>

              <div className="space-y-2">
                {includedItems.map((item) => (
                  <div
                    key={item}
                    className="flex items-center justify-between rounded-lg border px-4 py-3 text-sm"
                  >
                    <span>{item}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setIncludedItems((prev) =>
                          prev.filter((value) => value !== item)
                        )
                      }
                    >
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            {/* ========== BOOKING LIMITS (all optional) ========== */}
            <div className="space-y-5 border-t border-border pt-6">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Booking limits</h3>
                <p className="text-xs text-muted-foreground">All optional. Leave a box empty for no limit.</p>
              </div>

              {/* Order size: the unit follows the pricing model */}
              {unit ? (
                <div className="space-y-2">
                  <Label className="text-sm">
                    {isPerGuest ? "Number of guests" : unit === "hours" ? "Hours per booking" : unit === "days" ? "Days per booking" : "Units per booking"}
                  </Label>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { id: "orderMin", label: "Min", value: orderMin, set: setOrderMin, ph: isPerGuest ? "50" : unit === "hours" ? "3" : "1" },
                      { id: "orderMax", label: "Max", value: orderMax, set: setOrderMax, ph: isPerGuest ? "300" : "10" },
                    ].map((f) => (
                      <div key={f.id} className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                          {f.label}
                        </span>
                        <Input
                          id={f.id}
                          aria-label={`${f.label} ${unitText}`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={f.value}
                          onChange={(e) => f.set(e.target.value)}
                          placeholder={f.ph}
                          className="h-11 pl-12 pr-16"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                          {unitText}
                        </span>
                      </div>
                    ))}
                  </div>
                  {!isPerGuest && (
                    <p className="text-xs text-muted-foreground">
                      In {unitText}, because you charge per {unit === "hours" ? "hour" : unit === "days" ? "day" : "unit"}.
                    </p>
                  )}
                </div>
              ) : (
                <p className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                  Custom-quote services don&apos;t have order limits, because you agree the amount with each planner.
                </p>
              )}

              {/* Guest limit: only for services NOT charged per guest */}
              {!isPerGuest && (
                <div className="space-y-2">
                  <label className="flex cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={capacityOn}
                      onChange={(e) => {
                        setCapacityOn(e.target.checked);
                        if (!e.target.checked) {
                          setMinGuests("");
                          setMaxGuests("");
                        }
                      }}
                      className="h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="text-sm font-medium">Limit the number of guests</span>
                  </label>
                  {!capacityOn ? (
                    <p className="pl-7 text-xs text-muted-foreground">
                      Only if it matters, e.g. a photo booth for up to 200 guests. Not needed for a DJ or emcee.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 pl-7">
                      {[
                        { id: "minGuests", label: "Min", value: minGuests, set: setMinGuests, ph: "—" },
                        { id: "maxGuests", label: "Max", value: maxGuests, set: setMaxGuests, ph: "200" },
                      ].map((f) => (
                        <div key={f.id} className="relative">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                            {f.label}
                          </span>
                          <Input
                            id={f.id}
                            aria-label={`${f.label} guests`}
                            type="number"
                            min={0}
                            value={f.value}
                            onChange={(e) => f.set(e.target.value)}
                            placeholder={f.ph}
                            className="h-11 pl-12 pr-16"
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                            guests
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* How early */}
              <div className="space-y-2">
                <Label htmlFor="leadTime" className="text-sm">Booking notice</Label>
                <div className="relative">
                  <select
                    id="leadTime"
                    value={leadTimeDays}
                    onChange={(e) => setLeadTimeDays(e.target.value)}
                    className="h-11 w-full appearance-none rounded-md border border-input bg-transparent pl-3 pr-10 text-sm"
                    style={{ WebkitAppearance: "none" }}
                  >
                    {leadOptions.map((d) => (
                      <option key={d} value={String(d)}>
                        {d === 0 ? "Any date (no notice needed)" : `At least ${leadTimeOptionLabel(d)}`}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                </div>
                <p className="text-xs text-muted-foreground">How far ahead planners must book.</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ========== PAYMENT ========== */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Payment</CardTitle>
            <CardDescription>
              When planners pay you. They see the exact amounts and dates before sending a request.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Deposit */}
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={depositOn}
                  onChange={(e) => setDepositOn(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-primary"
                />
                <span className="text-sm font-medium">Ask for a deposit</span>
              </label>

              {!depositOn ? (
                <p className="pl-7 text-xs text-muted-foreground">
                  Planners pay part of the price soon after you accept, and the rest later.
                </p>
              ) : (
                <div className="space-y-2 pl-7">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="relative">
                      <select
                        id="depositPercent"
                        aria-label="Deposit amount"
                        value={depositPercent}
                        onChange={(e) => setDepositPercent(e.target.value)}
                        className="h-11 w-full appearance-none rounded-md border border-input bg-transparent pl-3 pr-10 text-sm"
                        style={{ WebkitAppearance: "none" }}
                      >
                        {depositPercentOptions.map((p) => (
                          <option key={p} value={String(p)}>
                            {p}% deposit
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    </div>
                    <div className="relative">
                      <select
                        id="depositDue"
                        aria-label="Deposit due"
                        value={depositDueDays}
                        onChange={(e) => setDepositDueDays(e.target.value)}
                        className="h-11 w-full appearance-none rounded-md border border-input bg-transparent pl-3 pr-10 text-sm"
                        style={{ WebkitAppearance: "none" }}
                      >
                        {depositDueOptions.map((d) => (
                          <option key={d} value={String(d)}>
                            Due in {d} {d === 1 ? "day" : "days"}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Counted from when you accept the request
                    {examplePrice > 0 &&
                      ` · e.g. RM ${((examplePrice * Number(depositPercent)) / 100).toLocaleString("en-MY", { maximumFractionDigits: 2 })} on a RM ${examplePrice.toLocaleString("en-MY")} booking`}
                  </p>
                </div>
              )}
            </div>

            {/* Full payment / remaining balance */}
            <div className="space-y-2 border-t border-border pt-5">
              <Label htmlFor="paymentDue" className="text-sm">
                {depositOn ? "Remaining balance due" : "Full payment due"}
              </Label>
              <div className="relative">
                <select
                  id="paymentDue"
                  value={paymentDueDays}
                  onChange={(e) => setPaymentDueDays(e.target.value)}
                  className="h-11 w-full appearance-none rounded-md border border-input bg-transparent pl-3 pr-10 text-sm"
                  style={{ WebkitAppearance: "none" }}
                >
                  {paymentOptions.map((d) => (
                    <option key={d} value={String(d)}>
                      {d === 0 ? "Any time before the event" : paymentDueOptionLabel(d)}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Add-ons */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="text-lg">Add-ons</CardTitle>
                <CardDescription>
                  Optional extras planners can add when booking, e.g. drone footage or a second
                  photographer. The price is added on top of the service price.
                </CardDescription>
              </div>
              <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-bold text-muted-foreground">
                Optional
              </span>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {addOns.length > 0 && (
              <div className="hidden grid-cols-[1fr_140px_40px] gap-3 px-1 text-xs font-medium text-muted-foreground sm:grid">
                <span>Add-on</span>
                <span>Price (RM)</span>
                <span />
              </div>
            )}

            {addOns.map((a) => (
              <div
                key={a.id}
                style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 120px) 40px", gap: 10, alignItems: "center" }}
              >
                <Input
                  value={a.name}
                  onChange={(e) => updateAddOn(a.id, "name", e.target.value)}
                  placeholder="e.g. Drone footage"
                  maxLength={80}
                  className="h-11 min-w-0"
                  aria-label="Add-on name"
                />
                <div className="relative" style={{ minWidth: 0 }}>
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                    +RM
                  </span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={a.price}
                    onChange={(e) => updateAddOn(a.id, "price", e.target.value)}
                    placeholder="350"
                    className="h-11 w-full min-w-0 pl-12"
                    aria-label="Add-on price"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeAddOn(a.id)}
                  aria-label={`Remove ${a.name || "add-on"}`}
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}

            {addOns.length < MAX_ADD_ONS && (
              <Button type="button" variant="outline" onClick={addAddOn} className="h-11 w-full border-dashed">
                <Plus className="mr-2 h-4 w-4" />
                {addOns.length === 0 ? "Add an add-on" : "Add another"}
              </Button>
            )}
            <p className="text-xs text-muted-foreground">
              Changing a price later doesn&apos;t affect bookings already made.
            </p>
          </CardContent>
        </Card>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" type="button" asChild className="h-11 w-full sm:w-auto">
            <Link href="/dashboard/services">Cancel</Link>
          </Button>

          <Button type="submit" disabled={isLoading || uploading > 0} className="h-11 w-full sm:w-auto">
            {(isLoading || uploading > 0) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {uploading > 0
              ? "Uploading photos..."
              : isLoading
                ? "Saving..."
                : isEditing
                  ? "Save changes"
                  : "Save Service"}
          </Button>
        </div>
      </div>

      {/* Summary sidebar */}
      <div className="hidden min-w-0 space-y-6 lg:block">
        <Card className="lg:sticky lg:top-24">
          <CardHeader>
            <CardTitle className="text-lg">
              Service Summary
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-5">
            {photos[0] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photos[0]} alt="" className="aspect-[16/10] w-full rounded-xl object-cover" />
            )}
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase text-muted-foreground">
                Service Name
              </p>
              <p className="font-semibold">
                {name || "Your service name"}
              </p>
            </div>

            <div className="border-t pt-4">
              <p className="text-xs font-medium uppercase text-muted-foreground">
                Pricing
              </p>
              <p className="mt-2 text-2xl font-bold text-primary">
                RM {Number(basePrice || 0).toLocaleString()}
              </p>
              <p className="text-sm text-muted-foreground">
                {PRICING_MODELS.find(
                  (model) => model.value === pricingModel
                )?.label}
              </p>
            </div>

            <div className="border-t pt-4">
              <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">
                Locations
              </p>
              <div className="flex flex-wrap gap-2">
                {locationsCovered.length > 0 ? (
                  locationsCovered.map((state) => (
                    <Badge key={state} variant="secondary">
                      {state}
                    </Badge>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No locations selected
                  </p>
                )}
              </div>
            </div>

            <div className="border-t pt-4">
              <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">
                Ordering
              </p>
              <p className="text-sm">
                {limitsSummary.length > 0 ? limitsSummary.join(" · ") : "No limits"}
              </p>
              {depositOn && (
                <p className="mt-1 text-sm text-muted-foreground">
                  Deposit: {depositPercent}% within {depositDueDays} {Number(depositDueDays) === 1 ? "day" : "days"} of accepting
                </p>
              )}
              <p className="mt-1 text-sm text-muted-foreground">
                {depositOn ? "Balance" : "Payment"}: {paymentDueOptionLabel(Number(paymentDueDays) || 0).toLowerCase()}
              </p>
            </div>

            <div className="border-t pt-4">
              <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">
                Add-ons
              </p>
              {filledAddOns.length > 0 ? (
                <ul className="space-y-1 text-sm">
                  {filledAddOns.map((a) => (
                    <li key={a.id} className="flex justify-between gap-3">
                      <span className="truncate">{a.name || "Untitled"}</span>
                      <span className="shrink-0 text-muted-foreground">
                        +RM {Number(a.price || 0).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No add-ons</p>
              )}
            </div>

            <div className="border-t pt-4">
              <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">
                Guest Capacity
              </p>
              <p className="text-sm">
                {minGuests || "—"} – {maxGuests || "—"} guests
              </p>
            </div>

            <div className="rounded-xl bg-muted/60 p-4 text-xs leading-relaxed text-muted-foreground">
              Your service details will be saved to your vendor profile.
            </div>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
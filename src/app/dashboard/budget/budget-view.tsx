"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { toast } from "sonner"
import {
  ChevronDown,
  FileText,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from "lucide-react"
import { getDictionary, type Locale } from "@/lib/i18n"

/* ================================================================
   Types (built on the server in page.tsx)
================================================================ */

export type BudgetData = {
  events: { id: string; label: string }[]
  eventId: string
  hasSavedTotal: boolean
  total: number
  planned: number
  booked: number
  paid: number
  vendorsBooked: number
  categoriesPlanned: number
  rows: {
    name: string
    planned: number
    booked: number
    paid: number
    vendors: string[]
    ownExpense: boolean
    /** Picked by the planner in "Edit budget" */
    chosen: boolean
  }[]
  due: { id: string; name: string; vendor: string; amount: number; date: string | null; waiting: boolean }[]
  nextPayment: { amount: number; count: number } | null
  docs: {
    key: string
    kind: "invoice" | "receipt"
    title: string
    subtitle: string
    amount: number
    href: string
  }[]
  expenses: { id: string; name: string; category: string; amount: number; receiptUrl: string | null }[]
  categoryOptions: string[]
}

const rm = (v: number) => `RM ${Math.round(v).toLocaleString("en-MY")}`

/** "42%" of a whole (null when there's nothing to compare against) */
const pct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100).toLocaleString("en-MY")}%` : null

const card = "rounded-2xl border border-border bg-card shadow-sm"
const btnPrimary =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
const btnSecondary =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-accent disabled:opacity-60"

/* ================================================================
   PAGE
================================================================ */

export default function BudgetView({ data, locale = "en" }: { data: BudgetData; locale?: Locale }) {
  const t = getDictionary(locale).budget
  const router = useRouter()
  const [budgetOpen, setBudgetOpen] = useState(false)
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const { total, paid, booked } = data
  const bookedNotPaid = Math.max(0, booked - paid)
  const left = total - booked
  const unallocated = data.hasSavedTotal ? total - data.planned : 0

  // Bar widths (as % of the total budget, or of what's booked if there's no total)
  const base = Math.max(total, booked, 1)
  const paidPct = Math.min(100, (paid / base) * 100)
  const bookedPct = Math.min(100 - paidPct, (bookedNotPaid / base) * 100)

  const deleteExpense = async (id: string) => {
    if (!confirm(t.confirmDelete)) return
    setDeletingId(id)
    try {
      const res = await fetch(`/api/budget/${data.eventId}/expenses/${id}`, { method: "DELETE" })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || t.somethingWrong)
      toast.success(t.expenseDeleted)
      router.refresh()
    } catch (e: any) {
      toast.error(e?.message || t.somethingWrong)
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div>
      {/* The dashboard page above shows the date, title and tabs */}
      <div style={{ display: "grid", gap: 20 }}>
        {/* ===== Event picker + actions ===== */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="min-w-0" style={{ display: "grid", gap: 4, maxWidth: "100%" }}>
            <span className="text-xs font-medium text-muted-foreground">{t.event}</span>
            <span className="relative" style={{ display: "block", maxWidth: "100%" }}>
              <select
                value={data.eventId}
                onChange={(e) => router.push(`/dashboard?tab=budget&event=${encodeURIComponent(e.target.value)}`)}
                className="h-10 rounded-lg border border-border bg-card pl-3 pr-9 text-sm font-semibold text-foreground"
                style={{ appearance: "none", WebkitAppearance: "none", maxWidth: "100%", cursor: "pointer" }}
              >
                {data.events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute text-muted-foreground"
                style={{ right: 10, top: "50%", transform: "translateY(-50%)", width: 16, height: 16 }}
              />
            </span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnSecondary} onClick={() => setBudgetOpen(true)}>
              <Pencil className="h-4 w-4" />
              {t.editBudget}
            </button>
            <button type="button" className={btnPrimary} onClick={() => setExpenseOpen(true)}>
              <Plus className="h-4 w-4" />
              {t.addExpense}
            </button>
          </div>
        </div>

        {/* ===== Summary ===== */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl bg-neutral-900 text-white lg:col-span-2" style={{ padding: 24 }}>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/70">{t.totalBudget}</p>
            <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
              {total > 0 ? (
                <p className="text-4xl font-extrabold tracking-tight sm:text-5xl">{rm(total)}</p>
              ) : (
                <button
                  type="button"
                  onClick={() => setBudgetOpen(true)}
                  className="text-left text-2xl font-extrabold tracking-tight underline decoration-white/30 underline-offset-4"
                >
                  {t.setBudget}
                </button>
              )}
              {total > 0 && (
                <div className="text-right">
                  {/* How much of the budget is used (booked + paid) */}
                  <p
                    className={`text-3xl font-extrabold tracking-tight ${booked > total ? "text-red-400" : "text-white"}`}
                  >
                    {pct(booked, total)}
                    <span className="ml-1.5 text-sm font-medium text-white/70">{t.used}</span>
                  </p>
                  <p className="text-sm text-white/80">
                    <span className="font-bold text-white">{rm(Math.abs(left))}</span>{" "}
                    {left >= 0 ? t.leftToSpend : t.overBudget}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-5 flex h-2.5 w-full overflow-hidden rounded-full bg-white/15">
              <div className="h-full bg-emerald-400" style={{ width: `${paidPct}%` }} />
              <div className="h-full bg-amber-400" style={{ width: `${bookedPct}%` }} />
            </div>

            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/85">
              <Legend color="bg-emerald-400" label={t.paid} value={rm(paid)} share={pct(paid, total)} />
              <Legend
                color="bg-amber-400"
                label={t.bookedNotPaid}
                value={rm(bookedNotPaid)}
                share={pct(bookedNotPaid, total)}
              />
              {total > 0 && (
                <Legend
                  color="bg-white/30"
                  label={t.left}
                  value={rm(Math.max(0, left))}
                  share={pct(Math.max(0, left), total)}
                />
              )}
            </div>
          </div>

          <div style={{ display: "grid", gap: 16 }}>
            <div className={card} style={{ padding: 20 }}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">{t.vendorsBooked}</p>
                  <p className="mt-1 text-3xl font-extrabold tracking-tight">
                    {data.categoriesPlanned > 0
                      ? t.ofN(data.vendorsBooked, data.categoriesPlanned)
                      : data.rows.filter((r) => r.booked > 0 && !r.ownExpense).length}
                  </p>
                </div>
                {data.categoriesPlanned > 0 && (
                  <p className="text-right text-xs font-semibold text-muted-foreground">
                    {data.categoriesPlanned - data.vendorsBooked > 0
                      ? t.categoriesToGo(data.categoriesPlanned - data.vendorsBooked)
                      : t.allBooked}
                  </p>
                )}
              </div>
            </div>
            <div className={card} style={{ padding: 20 }}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">{t.nextPayment}</p>
                  <p className="mt-1 text-3xl font-extrabold tracking-tight">
                    {data.nextPayment ? rm(data.nextPayment.amount) : "—"}
                  </p>
                </div>
                <p className="text-right text-xs font-semibold text-primary">
                  {data.nextPayment ? t.paymentsCount(data.nextPayment.count) : t.nothingDue}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ===== Body ===== */}
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {/* By category */}
          <section className={`${card} overflow-hidden lg:col-span-2`}>
            <div className="flex flex-wrap items-center justify-between gap-2" style={{ padding: "18px 20px" }}>
              <h2 className="text-lg font-bold tracking-tight">{t.byCategory}</h2>
              {unallocated !== 0 && (
                <p className={`text-sm ${unallocated < 0 ? "text-red-600" : "text-muted-foreground"}`}>
                  {unallocated > 0 ? t.unallocated(rm(unallocated)) : t.overAllocated(rm(-unallocated))}
                </p>
              )}
            </div>

            {data.rows.length === 0 ? (
              <div className="border-t border-border text-center" style={{ padding: "36px 20px" }}>
                <p className="font-semibold">{t.noCategories}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t.noCategoriesDesc}</p>
                <button type="button" className={`${btnSecondary} mt-4`} onClick={() => setBudgetOpen(true)}>
                  <Pencil className="h-4 w-4" />
                  {t.editBudget}
                </button>
              </div>
            ) : (
              <>
                {/* Column headings (tablet and up) */}
                <div
                  className="hidden border-y border-border bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground md:grid md:grid-cols-[1.6fr_1fr_1fr_1fr_1.4fr]"
                  style={{ padding: "10px 20px", gap: 16 }}
                >
                  <span>{t.category}</span>
                  <span>{t.planned}</span>
                  <span>{t.booked}</span>
                  <span>{t.paid}</span>
                  <span>{t.status}</span>
                </div>

                {data.rows.map((r) => (
                  <CategoryRow key={r.name} row={r} t={t} />
                ))}
              </>
            )}
          </section>

          {/* Side column */}
          <div style={{ display: "grid", gap: 16 }}>
            {/* Payments due */}
            <section className={card} style={{ padding: 20 }}>
              <h2 className="text-lg font-bold tracking-tight">{t.paymentsDue}</h2>
              {data.due.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">{t.noPaymentsDue}</p>
              ) : (
                <div className="mt-3" style={{ display: "grid", gap: 10 }}>
                  {data.due.map((d) => (
                    <div
                      key={d.id}
                      className={`rounded-xl border ${d.waiting ? "border-border bg-muted/30" : "border-amber-200 bg-amber-50/60"}`}
                      style={{ padding: 14 }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{d.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {[d.vendor, d.date ? t.eventOn(d.date) : null].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <p className="shrink-0 font-bold">{rm(d.amount)}</p>
                      </div>
                      {d.waiting ? (
                        <p className="mt-2 text-xs font-medium text-muted-foreground">{t.receiptSent}</p>
                      ) : (
                        <Link href="/dashboard/bookings" className={`${btnPrimary} mt-3 w-full`}>
                          {t.payNow}
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Receipts & invoices (+ own expenses) */}
            <section className={card} style={{ padding: 20 }}>
              <h2 className="text-lg font-bold tracking-tight">{t.receiptsInvoices}</h2>
              {data.docs.length === 0 && data.expenses.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">{t.noReceipts}</p>
              ) : (
                <ul className="mt-3" style={{ display: "grid", gap: 12 }}>
                  {data.docs.map((d) => (
                    <li key={d.key} className="flex items-center gap-3">
                      <DocIcon kind={d.kind} />
                      <a href={d.href} target="_blank" rel="noopener" className="min-w-0 flex-1 hover:underline">
                        <span className="block truncate text-sm font-semibold">{d.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[d.subtitle, d.kind === "invoice" ? t.gaffersInvoice : t.paymentReceipt]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </a>
                      <span className="shrink-0 text-sm font-bold">{rm(d.amount)}</span>
                    </li>
                  ))}
                  {data.expenses.map((e) => (
                    <li key={e.id} className="flex items-center gap-3">
                      <DocIcon kind="expense" />
                      <div className="min-w-0 flex-1">
                        {e.receiptUrl ? (
                          <a href={e.receiptUrl} target="_blank" rel="noopener" className="block truncate text-sm font-semibold hover:underline">
                            {e.name}
                          </a>
                        ) : (
                          <span className="block truncate text-sm font-semibold">{e.name}</span>
                        )}
                        <span className="block truncate text-xs text-muted-foreground">
                          {[t.ownExpense, e.receiptUrl ? t.receiptPhoto : t.noReceiptPhoto].join(" · ")}
                        </span>
                      </div>
                      <span className="shrink-0 text-sm font-bold">{rm(e.amount)}</span>
                      <button
                        type="button"
                        onClick={() => deleteExpense(e.id)}
                        disabled={deletingId === e.id}
                        aria-label={t.deleteExpense}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-red-600"
                      >
                        {deletingId === e.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>

      {budgetOpen && (
        <EditBudgetDialog data={data} t={t} onClose={() => setBudgetOpen(false)} onSaved={() => router.refresh()} />
      )}
      {expenseOpen && (
        <AddExpenseDialog data={data} t={t} onClose={() => setExpenseOpen(false)} onSaved={() => router.refresh()} />
      )}
    </div>
  )
}

type T = ReturnType<typeof getDictionary>["budget"]

/* ================================================================
   PIECES
================================================================ */

function Legend({
  color,
  label,
  value,
  share,
}: {
  color: string
  label: string
  value: string
  share?: string | null
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      {label} {value}
      {share && <span className="text-white/55">({share})</span>}
    </span>
  )
}

function DocIcon({ kind }: { kind: "invoice" | "receipt" | "expense" }) {
  const style =
    kind === "invoice"
      ? "bg-red-50 text-red-700"
      : kind === "receipt"
        ? "bg-emerald-50 text-emerald-700"
        : "bg-amber-50 text-amber-700"
  return (
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${style}`}>
      {kind === "invoice" ? <FileText className="h-4 w-4" /> : <Receipt className="h-4 w-4" />}
    </span>
  )
}

function CategoryRow({ row: r, t }: { row: BudgetData["rows"][number]; t: T }) {
  const who = r.vendors.length
    ? r.vendors.join(", ")
    : r.ownExpense
      ? t.ownExpense
      : t.notBookedYet

  // Status line + bar
  let bar = 0
  let barColor = "bg-emerald-500"
  let status: React.ReactNode
  if (r.booked === 0) {
    status = (
      <Link href="/vendors" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
        <Search className="h-3 w-3" />
        {t.findVendors}
      </Link>
    )
  } else if (r.planned === 0) {
    bar = 100
    barColor = "bg-amber-400"
    status = <span className="font-semibold text-amber-700">{t.noPlan}</span>
  } else if (r.booked > r.planned) {
    bar = 100
    barColor = "bg-red-500"
    status = (
      <span className="font-semibold text-red-600">
        {t.over(rm(r.booked - r.planned))}
        <span className="font-medium text-red-500"> · {pct(r.booked, r.planned)} {t.used}</span>
      </span>
    )
  } else {
    bar = (r.booked / r.planned) * 100
    status =
      r.booked === r.planned ? (
        <span className="font-semibold text-emerald-700">
          {t.onBudget}
          <span className="font-medium text-muted-foreground"> · 100% {t.used}</span>
        </span>
      ) : (
        <span className="font-semibold text-emerald-700">
          {t.spare(rm(r.planned - r.booked))}
          <span className="font-medium text-muted-foreground"> · {pct(r.booked, r.planned)} {t.used}</span>
        </span>
      )
  }

  const money = (v: number) => (v > 0 ? rm(v) : "—")

  return (
    <div
      className="grid gap-2 border-t border-border md:grid-cols-[1.6fr_1fr_1fr_1fr_1.4fr] md:items-center md:gap-4"
      style={{ padding: "14px 20px" }}
    >
      <div className="min-w-0">
        <p className="truncate font-semibold">{r.name}</p>
        <p className="truncate text-xs text-muted-foreground">{who}</p>
      </div>

      {/* Tablet and up: three columns */}
      <span className="hidden text-sm md:block">{money(r.planned)}</span>
      <span className="hidden text-sm md:block">{money(r.booked)}</span>
      <span className="hidden text-sm md:block">{money(r.paid)}</span>

      {/* Phones: one line */}
      <p className="text-xs text-muted-foreground md:hidden">
        {t.planned} {money(r.planned)} · {t.booked} {money(r.booked)} · {t.paid} {money(r.paid)}
      </p>

      <div className="min-w-0">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, bar)}%` }} />
        </div>
        <div className="mt-1.5 text-xs">{status}</div>
      </div>
    </div>
  )
}

/* ================================================================
   DIALOGS
================================================================ */

function Modal({
  title,
  onClose,
  busy,
  children,
  footer,
}: {
  title: string
  onClose: () => void
  busy: boolean
  children: React.ReactNode
  footer: React.ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [busy, onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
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
        style={{
          width: "100%",
          maxWidth: 480,
          maxHeight: "calc(100vh - 32px)",
          borderRadius: 20,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border" style={{ padding: "16px 20px" }}>
          <h2 className="text-lg font-bold tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div style={{ padding: 20, overflowY: "auto" }}>{children}</div>
        <div className="flex justify-end gap-2 border-t border-border" style={{ padding: "12px 20px" }}>
          {footer}
        </div>
      </div>
    </div>
  )
}

const inputClass =
  "h-11 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"

function MoneyInput({
  value,
  onChange,
  placeholder,
  id,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  id?: string
}) {
  return (
    <div className="relative" style={{ minWidth: 0 }}>
      <span className="pointer-events-none absolute text-sm font-medium text-muted-foreground" style={{ left: 12, top: 12 }}>
        RM
      </span>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "0"}
        className={inputClass}
        style={{ paddingLeft: 42, minWidth: 0 }}
      />
    </div>
  )
}

function EditBudgetDialog({
  data,
  t,
  onClose,
  onSaved,
}: {
  data: BudgetData
  t: T
  onClose: () => void
  onSaved: () => void
}) {
  const [total, setTotal] = useState(data.hasSavedTotal ? String(Math.round(data.total)) : "")
  // The categories the planner has picked for this event, in their order
  const [picked, setPicked] = useState<{ name: string; planned: string }[]>(() =>
    data.rows
      .filter((r) => r.chosen)
      .map((r) => ({ name: r.name, planned: r.planned > 0 ? String(r.planned) : "" }))
  )
  const [saving, setSaving] = useState(false)

  // Only the app's categories, minus the ones already picked
  const available = data.categoryOptions.filter((c) => !picked.some((p) => p.name === c))
  const addCategory = (name: string) => {
    if (!name || picked.some((p) => p.name === name)) return
    setPicked((list) => [...list, { name, planned: "" }])
  }
  const removeCategory = (name: string) => setPicked((list) => list.filter((p) => p.name !== name))
  const setAmount = (name: string, v: string) =>
    setPicked((list) => list.map((p) => (p.name === name ? { ...p, planned: v } : p)))

  const sum = picked.reduce((s, p) => s + (Number(p.planned) || 0), 0)
  const totalNum = Number(total) || 0

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch(`/api/budget/${data.eventId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          total: total === "" ? null : Number(total),
          // Only the picked categories are kept; anything removed is deleted
          categories: picked.map((p) => ({ name: p.name, planned: Number(p.planned) || 0 })),
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || t.somethingWrong)
      toast.success(t.saved)
      onSaved()
      onClose()
    } catch (e: any) {
      toast.error(e?.message || t.somethingWrong)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={t.editBudget}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose} disabled={saving}>
            {t.cancel}
          </button>
          <button type="button" className={btnPrimary} onClick={save} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {t.save}
          </button>
        </>
      }
    >
      <div style={{ display: "grid", gap: 6 }}>
        <label htmlFor="budget-total" className="text-sm font-semibold">
          {t.totalBudget}
        </label>
        <MoneyInput id="budget-total" value={total} onChange={setTotal} placeholder="10000" />
      </div>

      <div className="mt-6 flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">{t.perCategory}</p>
        <p className={`text-xs ${totalNum > 0 && sum > totalNum ? "text-red-600" : "text-muted-foreground"}`}>
          {totalNum > 0 ? t.allocated(rm(sum), rm(totalNum)) : rm(sum)}
        </p>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">{t.perCategoryHint}</p>

      <div className="mt-3" style={{ display: "grid", gap: 10 }}>
        {picked.length === 0 && (
          <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            {t.noCategoriesPicked}
          </p>
        )}

        {picked.map((p) => (
          <div
            key={p.name}
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) minmax(0, 150px) 36px",
              alignItems: "center",
              gap: 10,
            }}
          >
            <span className="truncate text-sm">{p.name}</span>
            <MoneyInput value={p.planned} onChange={(v) => setAmount(p.name, v)} />
            <button
              type="button"
              onClick={() => removeCategory(p.name)}
              aria-label={`${t.removeCategory} ${p.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-red-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}

        {/* Add one of the app's categories */}
        {available.length > 0 && (
          <div className="relative" style={{ minWidth: 0 }}>
            <Plus
              className="pointer-events-none absolute text-muted-foreground"
              style={{ left: 12, top: "50%", transform: "translateY(-50%)", width: 16, height: 16 }}
            />
            <select
              value=""
              onChange={(e) => addCategory(e.target.value)}
              aria-label={t.addCategory}
              className="h-11 w-full rounded-lg border border-dashed border-border bg-transparent text-sm font-medium text-foreground"
              style={{ appearance: "none", WebkitAppearance: "none", paddingLeft: 36, paddingRight: 32, cursor: "pointer" }}
            >
              <option value="">{t.addCategory}</option>
              {available.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute text-muted-foreground"
              style={{ right: 10, top: "50%", transform: "translateY(-50%)", width: 16, height: 16 }}
            />
          </div>
        )}
      </div>
    </Modal>
  )
}

function AddExpenseDialog({
  data,
  t,
  onClose,
  onSaved,
}: {
  data: BudgetData
  t: T
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState("")
  const [category, setCategory] = useState(data.categoryOptions[0] ?? "")
  const [amount, setAmount] = useState("")
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const upload = async (file: File) => {
    if (!file.type.startsWith("image/") && file.type !== "application/pdf") {
      toast.error(t.receiptType)
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t.receiptTooBig)
      return
    }
    setUploading(true)
    try {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: form })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.url) throw new Error(t.somethingWrong)
      setReceiptUrl(json.url)
    } catch (e: any) {
      toast.error(e?.message || t.somethingWrong)
    } finally {
      setUploading(false)
    }
  }

  const save = async () => {
    if (!name.trim() || !(Number(amount) > 0)) {
      toast.error(t.fillNameAmount)
      return
    }
    setSaving(true)
    try {
      const res = await fetch(`/api/budget/${data.eventId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, category, amount: Number(amount), receiptUrl }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || t.somethingWrong)
      toast.success(t.expenseAdded)
      onSaved()
      onClose()
    } catch (e: any) {
      toast.error(e?.message || t.somethingWrong)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={t.addExpense}
      onClose={onClose}
      busy={saving || uploading}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose} disabled={saving}>
            {t.cancel}
          </button>
          <button type="button" className={btnPrimary} onClick={save} disabled={saving || uploading}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {t.add}
          </button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{t.addExpenseHint}</p>

      <div className="mt-4" style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "grid", gap: 6 }}>
          <label htmlFor="exp-name" className="text-sm font-semibold">
            {t.expenseName}
          </label>
          <input
            id="exp-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            placeholder={t.expenseNamePh}
            className={inputClass}
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
          <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
            <label htmlFor="exp-cat" className="text-sm font-semibold">
              {t.category}
            </label>
            <div className="relative" style={{ minWidth: 0 }}>
              <select
                id="exp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
                style={{ appearance: "none", WebkitAppearance: "none", paddingRight: 32, cursor: "pointer" }}
              >
                {data.categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute text-muted-foreground"
                style={{ right: 10, top: "50%", transform: "translateY(-50%)", width: 16, height: 16 }}
              />
            </div>
          </div>
          <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
            <label htmlFor="exp-amount" className="text-sm font-semibold">
              {t.amount}
            </label>
            <MoneyInput id="exp-amount" value={amount} onChange={setAmount} />
          </div>
        </div>

        <div style={{ display: "grid", gap: 6 }}>
          <span className="text-sm font-semibold">{t.receiptOptional}</span>
          {receiptUrl ? (
            <div className="flex items-center gap-3 rounded-lg border border-border" style={{ padding: 10 }}>
              <Receipt className="h-4 w-4 text-emerald-700" />
              <a href={receiptUrl} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
                {t.receiptAdded}
              </a>
              <button
                type="button"
                onClick={() => setReceiptUrl(null)}
                aria-label={t.deleteExpense}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-border text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
              style={{ height: 56 }}
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
              {uploading ? t.uploading : t.uploadReceipt}
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ""
              if (f) void upload(f)
            }}
          />
        </div>
      </div>
    </Modal>
  )
}

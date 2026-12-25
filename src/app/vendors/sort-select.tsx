"use client"

import { ChevronDown } from "lucide-react"
import { SEARCH_FORM_ID } from "./vendor-search"

/**
 * "Sort by price" menu. It belongs to the search form (form="…"), so changing it
 * re-runs the search with the same filters. Empty = the default order.
 */
export default function SortSelect({
  sort,
  labels,
}: {
  sort?: string
  labels: { sortBy: string; default: string; low: string; high: string }
}) {
  return (
    <label className="relative inline-flex h-10 items-center rounded-xl border border-border bg-card pl-3.5 pr-9 text-sm text-foreground">
      <span className="mr-1.5 hidden text-muted-foreground sm:inline">{labels.sortBy}</span>
      <select
        form={SEARCH_FORM_ID}
        name="sort"
        defaultValue={sort || ""}
        onChange={(e) => (document.getElementById(SEARCH_FORM_ID) as HTMLFormElement | null)?.requestSubmit()}
        aria-label={labels.sortBy}
        className="cursor-pointer border-0 bg-transparent p-0 font-semibold outline-none"
        style={{ appearance: "none", WebkitAppearance: "none" }}
      >
        <option value="">{labels.default}</option>
        <option value="price_asc">{labels.low}</option>
        <option value="price_desc">{labels.high}</option>
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
    </label>
  )
}

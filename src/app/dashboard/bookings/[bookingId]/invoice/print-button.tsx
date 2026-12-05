"use client"

import { Download } from "lucide-react"

/** Opens the browser's print dialog, where "Save as PDF" downloads the invoice */
export function PrintButton({ label = "Download PDF" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
    >
      <Download className="h-4 w-4" />
      {label}
    </button>
  )
}

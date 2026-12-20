/** Shown straight away while the vendor list loads */
export default function VendorsLoading() {
  const block = "animate-pulse rounded-2xl bg-muted"
  return (
    <div className="min-h-screen bg-background" aria-busy="true" aria-live="polite">
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <span className="sr-only">Loading…</span>
        <div className={`${block} h-9 w-64 max-w-full`} />
        <div className={`${block} mt-3 h-4 w-96 max-w-full`} />
        <div className={`${block} mt-6 h-12 w-full`} />
        <div className="mt-6 flex gap-2 overflow-hidden">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={`${block} h-9 w-28 shrink-0 rounded-full`} />
          ))}
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="aspect-[16/10] animate-pulse bg-muted" />
              <div className="space-y-2 p-5">
                <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
                <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}

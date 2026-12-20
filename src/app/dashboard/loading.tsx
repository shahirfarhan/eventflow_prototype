/**
 * Shown straight away while a dashboard page loads (instead of the old page sitting there,
 * which makes people tap again on slow connections).
 */
export default function DashboardLoading() {
  const block = "animate-pulse rounded-2xl bg-muted"
  return (
    <div className="min-h-screen bg-background" aria-busy="true" aria-live="polite">
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:py-10 lg:px-8">
        <span className="sr-only">Loading…</span>
        {/* Header */}
        <div className={`${block} h-4 w-40`} />
        <div className={`${block} mt-3 h-9 w-72 max-w-full`} />
        {/* Tabs */}
        <div className={`${block} mt-6 h-12 w-full max-w-2xl`} />
        {/* Top cards */}
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className={`${block} h-56 lg:col-span-2`} />
          <div className={`${block} h-56`} />
        </div>
        {/* Stats */}
        <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${block} h-28`} />
          ))}
        </div>
        {/* List */}
        <div className={`${block} mt-5 h-72`} />
      </main>
    </div>
  )
}

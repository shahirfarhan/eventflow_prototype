"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

/** One row of category chips that scrolls sideways, with arrows on desktop */
export default function CategoryChips({
  items,
}: {
  items: { label: string; href: string; active: boolean }[]
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(false)

  const update = () => {
    const el = rowRef.current
    if (!el) return
    setCanLeft(el.scrollLeft > 4)
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }

  useEffect(() => {
    update()
    // Bring the selected chip into view
    rowRef.current?.querySelector<HTMLElement>("[aria-current='page']")?.scrollIntoView({
      block: "nearest",
      inline: "center",
    })
    window.addEventListener("resize", update)
    return () => window.removeEventListener("resize", update)
  }, [])

  const scrollBy = (dir: 1 | -1) =>
    rowRef.current?.scrollBy({ left: dir * Math.round((rowRef.current.clientWidth || 600) * 0.7), behavior: "smooth" })

  return (
    <div className="relative -mr-4 sm:mr-0">
      <div
        ref={rowRef}
        onScroll={update}
        className="flex gap-2 overflow-x-auto pr-4 sm:gap-2.5 sm:pr-0 [&::-webkit-scrollbar]:hidden"
        style={{ scrollbarWidth: "none" }}
      >
        {items.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            aria-current={c.active ? "page" : undefined}
            className={cn(
              "inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors sm:h-11 sm:px-[18px] sm:text-[15px]",
              c.active
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground hover:border-foreground/30",
            )}
          >
            {c.label}
          </Link>
        ))}
      </div>

      {/* Fades + arrows (desktop) */}
      {canLeft && (
        <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-24 items-center bg-gradient-to-r from-background via-background/80 to-transparent sm:flex">
          <button
            type="button"
            onClick={() => scrollBy(-1)}
            aria-label="Previous categories"
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card"
          >
            <ChevronLeft className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}
      {canRight && (
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-28 items-center justify-end bg-gradient-to-l from-background via-background/80 to-transparent sm:flex">
          <button
            type="button"
            onClick={() => scrollBy(1)}
            aria-label="More categories"
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card"
          >
            <ChevronRight className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}
    </div>
  )
}

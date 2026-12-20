"use client"

import { startTransition, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { RefreshCw, WifiOff, AlertTriangle } from "lucide-react"

/**
 * Shown instead of a crash when a page fails to load or a component throws
 * (covers every page under the root layout, so the header stays in place).
 */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const router = useRouter()
  const [ms, setMs] = useState(false)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    console.error(error)
    setMs(document.documentElement.lang?.toLowerCase().startsWith("ms") ?? false)
    setOffline(!navigator.onLine)
  }, [error])

  // A dropped connection while moving between pages often shows up as a failed chunk/fetch
  const connectionProblem =
    offline || /ChunkLoadError|Loading chunk|Failed to fetch|Load failed|NetworkError|network/i.test(
      `${error?.name} ${error?.message}`,
    )

  const retry = () =>
    startTransition(() => {
      router.refresh() // re-fetch the server part of the page
      reset() // and re-render it
    })

  const t = ms
    ? {
        connTitle: "Masalah sambungan",
        connText: "Kami tidak dapat memuatkan halaman ini. Semak internet anda dan cuba lagi.",
        title: "Halaman ini tidak dapat dimuatkan",
        text: "Ada masalah di pihak kami. Cuba lagi, dan jika masalah berterusan, kembali sebentar lagi.",
        retry: "Cuba lagi",
        home: "Ke papan pemuka",
      }
    : {
        connTitle: "Connection problem",
        connText: "We couldn't load this page. Check your internet and try again.",
        title: "This page couldn't load",
        text: "Something went wrong on our side. Try again, and if it keeps happening, come back in a little while.",
        retry: "Try again",
        home: "Go to dashboard",
      }

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          {connectionProblem ? <WifiOff className="h-6 w-6" /> : <AlertTriangle className="h-6 w-6" />}
        </span>
        <h1 className="mt-4 text-xl font-bold text-foreground">{connectionProblem ? t.connTitle : t.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{connectionProblem ? t.connText : t.text}</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={retry}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-foreground px-5 text-sm font-semibold text-background transition-opacity hover:opacity-90"
          >
            <RefreshCw className="h-4 w-4" />
            {t.retry}
          </button>
          <Link
            href="/dashboard"
            className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
          >
            {t.home}
          </Link>
        </div>
        {error?.digest && <p className="mt-6 text-xs text-muted-foreground/70">Ref: {error.digest}</p>}
      </div>
    </div>
  )
}

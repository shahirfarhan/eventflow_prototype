"use client"

import { useEffect, useState } from "react"
import { Wifi, WifiOff } from "lucide-react"

/**
 * A slim bar at the top of the screen while the device is offline,
 * then a short "Back online" note when the connection returns.
 * Put it once in the root layout, inside <body>.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false)
  const [backOnline, setBackOnline] = useState(false)
  const [ms, setMs] = useState(false)

  useEffect(() => {
    setMs(document.documentElement.lang?.toLowerCase().startsWith("ms") ?? false)
    setOffline(!navigator.onLine)

    let timer: ReturnType<typeof setTimeout> | undefined
    const goOffline = () => {
      clearTimeout(timer)
      setBackOnline(false)
      setOffline(true)
    }
    const goOnline = () => {
      setOffline(false)
      setBackOnline(true)
      timer = setTimeout(() => setBackOnline(false), 3000)
    }
    window.addEventListener("offline", goOffline)
    window.addEventListener("online", goOnline)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("offline", goOffline)
      window.removeEventListener("online", goOnline)
    }
  }, [])

  if (!offline && !backOnline) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className={
        offline
          ? "fixed inset-x-0 top-0 z-[100] flex items-center justify-center gap-2 bg-foreground px-4 py-2 text-center text-sm font-medium text-background"
          : "fixed inset-x-0 top-0 z-[100] flex items-center justify-center gap-2 bg-emerald-600 px-4 py-2 text-center text-sm font-medium text-white"
      }
      style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
    >
      {offline ? <WifiOff className="h-4 w-4 shrink-0" /> : <Wifi className="h-4 w-4 shrink-0" />}
      {offline
        ? ms
          ? "Anda di luar talian. Perubahan tidak akan disimpan sehingga anda bersambung semula."
          : "You're offline. Changes won't be saved until you reconnect."
        : ms
          ? "Kembali dalam talian"
          : "Back online"}
    </div>
  )
}

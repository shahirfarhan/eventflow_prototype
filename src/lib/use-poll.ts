"use client"

import { useEffect, useRef } from "react"

/**
 * Runs `task` every `intervalMs`, but politely:
 *  - Pauses while the tab is hidden (phone screen off, another tab open) or the device is offline
 *  - Catches up straight away when the tab comes back or the connection returns
 *  - Backs off after failures: 1 min → 2 min → 4 min → 5 min max, back to normal after a success
 *  - Never runs two checks at once
 *
 * `task` should return false (or throw) when the check failed, so the backoff kicks in.
 *
 *   usePoll(loadNotifications, 30_000)
 *   usePoll(() => load({ silent: true }), 6_000, { enabled: open, runOnStart: false })
 */
export function usePoll(
  task: () => Promise<boolean | void>,
  intervalMs: number,
  {
    enabled = true,
    runOnStart = true,
    maxBackoffMs = 5 * 60_000,
  }: { enabled?: boolean; runOnStart?: boolean; maxBackoffMs?: number } = {},
) {
  // Always call the latest version of task without restarting the timer
  const taskRef = useRef(task)
  taskRef.current = task

  useEffect(() => {
    if (!enabled) return

    let stopped = false
    let running = false
    let failures = 0
    let lastRun = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    const canRun = () =>
      document.visibilityState === "visible" && (typeof navigator === "undefined" || navigator.onLine !== false)

    const schedule = (ms: number) => {
      clearTimeout(timer)
      timer = setTimeout(tick, ms)
    }

    async function tick() {
      if (stopped) return
      // Hidden or offline: stop here; wake() starts again when that changes
      if (!canRun()) return
      if (running) return schedule(intervalMs)

      running = true
      lastRun = Date.now()
      let ok = true
      try {
        ok = (await taskRef.current()) !== false
      } catch {
        ok = false
      }
      running = false
      if (stopped) return

      failures = ok ? 0 : failures + 1
      const delay = ok
        ? intervalMs
        : Math.min(Math.max(intervalMs, 60_000) * 2 ** (failures - 1), maxBackoffMs)
      schedule(delay)
    }

    // Tab visible again / back online → check now (unless we just did)
    const wake = () => {
      if (stopped || !canRun()) return
      if (Date.now() - lastRun < 2000) return
      failures = 0
      clearTimeout(timer)
      void tick()
    }

    if (runOnStart) void tick()
    else schedule(intervalMs)

    document.addEventListener("visibilitychange", wake)
    window.addEventListener("online", wake)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", wake)
      window.removeEventListener("online", wake)
    }
  }, [enabled, intervalMs, runOnStart, maxBackoffMs])
}

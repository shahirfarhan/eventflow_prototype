"use client"

import { useCallback, useRef } from "react"

/**
 * Stops double taps: while one action is running, extra taps do nothing.
 * (A `disabled` button only kicks in after React re-renders, so a fast
 * double tap can still get through; this ref blocks it straight away.)
 *
 *   const once = useOnce()
 *   <button onClick={() => once(save)} />
 *
 *   // For actions that navigate away on success, stay locked so the
 *   // button can't be tapped again while the next page loads:
 *   once(save, { keepLockedOnSuccess: true })
 */
export function useOnce() {
  const running = useRef(false)
  return useCallback(
    async <T,>(fn: () => Promise<T>, { keepLockedOnSuccess = false } = {}): Promise<T | undefined> => {
      if (running.current) return undefined
      running.current = true
      let ok = false
      try {
        const result = await fn()
        ok = true
        return result
      } finally {
        if (!(ok && keepLockedOnSuccess)) running.current = false
      }
    },
    [],
  )
}

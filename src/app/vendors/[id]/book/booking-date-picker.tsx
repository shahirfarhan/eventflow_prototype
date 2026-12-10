'use client'

import { useEffect, useMemo, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Calendar } from '@/components/ui/calendar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Calendar as CalendarIcon } from 'lucide-react'
import { format } from 'date-fns'
import { earliestDateKey, leadTimeText } from '@/lib/service-limits'

interface BookingDatePickerProps {
  vendorId: string
  defaultDate?: string | Date
  /** The service must be booked at least this many days ahead */
  leadTimeDays?: number | null
}

/**
 * The calendar's day as "YYYY-MM-DD", using the date the person clicked
 * (not toISOString, which shifts to the day before in Malaysia).
 */
const keyOf = (d: Date) => format(d, 'yyyy-MM-dd')

export default function BookingDatePicker({
  vendorId,
  defaultDate,
  leadTimeDays,
}: BookingDatePickerProps) {
  const [date, setDate] = useState<Date | undefined>(
    defaultDate ? new Date(defaultDate) : undefined
  )

  const [blocked, setBlocked] = useState<Set<string>>(new Set())

  // Update date whenever the selected event changes
  useEffect(() => {
    if (defaultDate) {
      setDate(new Date(defaultDate))
    } else {
      setDate(undefined)
    }
  }, [defaultDate])

  // Get vendor's unavailable dates
  useEffect(() => {
    let cancelled = false

    const run = async () => {
      const res = await fetch(
        `/api/vendors/${vendorId}/availability`,
        { cache: 'no-store' }
      )

      if (!res.ok) return

      const json = await res.json()

      const set = new Set<string>(
        Array.isArray(json?.blocked) ? json.blocked : []
      )

      if (!cancelled) {
        setBlocked(set)
      }
    }

    run()

    return () => {
      cancelled = true
    }
  }, [vendorId])

  // First date planners can pick: today, or later if the vendor needs notice
  const firstKey = useMemo(() => earliestDateKey(leadTimeDays), [leadTimeDays])

  const isBlocked = (d: Date) => blocked.has(keyOf(d))
  const tooSoon = (d: Date) => keyOf(d) < firstKey

  // The event's date can be too soon for this vendor: show it, but flag it
  const chosenTooSoon = date ? tooSoon(date) : false

  return (
    <div className="space-y-3">
      <Label className="text-sm font-medium">Event Date</Label>

      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className="w-full justify-start text-left font-normal h-11"
          >
            <CalendarIcon className="mr-2 h-4 w-4" />

            {date ? (
              format(date, 'PPP')
            ) : (
              <span className="text-muted-foreground">Select a date</span>
            )}
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-auto p-0">
          <Calendar
            mode="single"
            selected={date}
            onSelect={setDate}
            disabled={(d) => tooSoon(d) || isBlocked(d)}
            initialFocus
          />
        </PopoverContent>
      </Popover>

      <Input
        type="hidden"
        name="date"
        value={date ? keyOf(date) : ''}
      />

      {chosenTooSoon && leadTimeDays ? (
        <div className="text-sm text-red-600">
          This vendor needs to be booked at least {leadTimeText(leadTimeDays)} ahead. Please choose a
          later date.
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">
          {leadTimeDays && leadTimeDays > 0
            ? `Book at least ${leadTimeText(leadTimeDays)} ahead. Faded dates are unavailable.`
            : 'Dates shown as faded are unavailable for this vendor.'}
        </div>
      )}
    </div>
  )
}

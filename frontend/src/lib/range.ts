import { addCalendarDays } from '../features/customer/api'

export type RangePreset = 'today' | 'last7' | 'thisMonth' | 'lastMonth'
export interface DateRange {
  from: string
  to: string
}

/** `today` is a salon-local YYYY-MM-DD key. Both ends are inclusive. */
export function presetRange(preset: RangePreset, today: string): DateRange {
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'last7':
      return { from: addCalendarDays(today, -6), to: today }
    case 'thisMonth':
      return { from: `${today.slice(0, 8)}01`, to: today }
    case 'lastMonth': {
      const firstOfThis = `${today.slice(0, 8)}01`
      const to = addCalendarDays(firstOfThis, -1)
      return { from: `${to.slice(0, 8)}01`, to }
    }
  }
}

export function monthStart(today: string): string {
  return `${today.slice(0, 8)}01`
}

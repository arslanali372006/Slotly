import type { HourBlock } from './api'

export interface TimeRange {
  start: string
  end: string
}

/** Index 0 = Monday ... 6 = Sunday, matching the backend. */
export type WeekDays = TimeRange[][]

const toShort = (time: string): string => time.slice(0, 5)
const toLong = (time: string): string => (time.length === 5 ? `${time}:00` : time)

export function blocksToDays(blocks: HourBlock[]): WeekDays {
  const days: WeekDays = Array.from({ length: 7 }, () => [])
  for (const block of blocks) {
    days[block.weekday]?.push({ start: toShort(block.start_time), end: toShort(block.end_time) })
  }
  return days.map((ranges) => ranges.sort((a, b) => a.start.localeCompare(b.start)))
}

export function daysToBlocks(days: WeekDays): HourBlock[] {
  return days.flatMap((ranges, weekday) =>
    ranges.map((range) => ({ weekday, start_time: toLong(range.start), end_time: toLong(range.end) })),
  )
}

export type HoursProblem = { day: number; kind: 'incomplete' | 'order' | 'overlap' }

export function validateDays(days: WeekDays): HoursProblem[] {
  const problems: HoursProblem[] = []
  days.forEach((ranges, day) => {
    const sorted = [...ranges].sort((a, b) => a.start.localeCompare(b.start))
    for (const range of sorted) {
      if (!range.start || !range.end) {
        problems.push({ day, kind: 'incomplete' })
      } else if (range.end <= range.start) {
        problems.push({ day, kind: 'order' })
      }
    }
    for (let index = 1; index < sorted.length; index += 1) {
      const previous = sorted[index - 1]
      const current = sorted[index]
      if (previous && current && previous.end && current.start && current.start < previous.end) {
        problems.push({ day, kind: 'overlap' })
      }
    }
  })
  return problems
}

export const DEFAULT_RANGE: TimeRange = { start: '09:00', end: '18:00' }

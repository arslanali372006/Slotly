import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatDuration, formatMoney, formatRelativeDay, formatTime } from './format'

describe('format helpers', () => {
  it('formats integer currency without fractional digits', () => {
    expect(formatMoney(1250, 'en-US')).toContain('1,250')
    expect(formatMoney(1250, 'en-US')).toContain('PKR')
  })

  it('formats dates and times in the salon timezone', () => {
    const instant = '2026-03-10T11:00:00+05:00'
    expect(formatDate(instant, 'en-US')).toContain('2026')
    expect(formatTime(instant, 'en-US')).toContain('11:00')
    expect(formatDateTime(instant, 'en-US')).toContain('11:00')
  })

  it('formats durations in hours and minutes', () => {
    expect(formatDuration(90, 'en-US')).toBe('1 hr 30 min')
    expect(formatDuration(45, 'en-US')).toBe('45 min')
  })

  it('uses the salon calendar day for relative labels', () => {
    expect(formatRelativeDay('2026-03-10', new Date('2026-03-09T12:00:00+05:00'), 'en-US')).toBe('tomorrow')
  })
})

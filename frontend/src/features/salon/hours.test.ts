import { describe, expect, it } from 'vitest'
import { blocksToDays, daysToBlocks, validateDays } from './hours'

describe('weekly hours helpers', () => {
  it('round-trips blocks and keeps Monday as day 0', () => {
    const blocks = [
      { weekday: 0, start_time: '09:00:00', end_time: '13:00:00' },
      { weekday: 0, start_time: '14:00:00', end_time: '18:00:00' },
      { weekday: 5, start_time: '10:00:00', end_time: '16:00:00' },
    ]
    const days = blocksToDays(blocks)
    expect(days[0]).toHaveLength(2)
    expect(days[1]).toHaveLength(0)
    expect(days[5]?.[0]).toEqual({ start: '10:00', end: '16:00' })
    expect(daysToBlocks(days)).toEqual(blocks)
  })

  it('flags an end before the start and overlapping blocks', () => {
    const days = blocksToDays([])
    days[2] = [{ start: '12:00', end: '11:00' }]
    days[3] = [
      { start: '09:00', end: '13:00' },
      { start: '12:00', end: '15:00' },
    ]
    expect(validateDays(days)).toEqual([
      { day: 2, kind: 'order' },
      { day: 3, kind: 'overlap' },
    ])
  })

  it('accepts a lunch break between two blocks', () => {
    const days = blocksToDays([])
    days[1] = [
      { start: '09:00', end: '13:00' },
      { start: '14:00', end: '18:00' },
    ]
    expect(validateDays(days)).toEqual([])
  })
})

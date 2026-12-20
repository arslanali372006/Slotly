import { describe, expect, it } from 'vitest'
import { presetRange } from './range'

describe('presetRange', () => {
  it('covers today and the last seven days inclusively', () => {
    expect(presetRange('today', '2026-12-20')).toEqual({ from: '2026-12-20', to: '2026-12-20' })
    expect(presetRange('last7', '2026-12-20')).toEqual({ from: '2026-12-14', to: '2026-12-20' })
  })
  it('handles month boundaries', () => {
    expect(presetRange('thisMonth', '2026-12-20')).toEqual({ from: '2026-12-01', to: '2026-12-20' })
    expect(presetRange('lastMonth', '2026-12-20')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(presetRange('lastMonth', '2026-01-05')).toEqual({ from: '2025-12-01', to: '2025-12-31' })
    expect(presetRange('last7', '2026-03-03')).toEqual({ from: '2026-02-25', to: '2026-03-03' })
  })
})

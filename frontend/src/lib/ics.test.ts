import { describe, expect, it } from 'vitest'
import { createIcsContent } from './ics'

describe('calendar export', () => {
  it('creates a calendar event with escaped text and UTC timestamps', () => {
    const content = createIcsContent(
      {
        id: 'booking-id',
        startAt: '2026-03-10T11:00:00+05:00',
        endAt: '2026-03-10T11:45:00+05:00',
        title: 'Cut, style',
        description: 'Salon; stylist\\nDetails',
      },
      new Date('2026-03-01T10:00:00.000Z'),
    )

    expect(content).toContain('DTSTART:20260310T060000Z')
    expect(content).toContain('DTEND:20260310T064500Z')
    expect(content).toContain('SUMMARY:Cut\\, style')
    expect(content).toContain('DESCRIPTION:Salon\\; stylist\\\\nDetails')
  })
})

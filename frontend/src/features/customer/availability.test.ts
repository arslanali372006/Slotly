import { describe, expect, it } from 'vitest'
import { chooseAvailableStaff, mergeAvailableSlots } from './availability'

describe('availability merging', () => {
  it('deduplicates times while retaining the staff members who can provide them', () => {
    const slots = mergeAvailableSlots([
      {
        staff_id: 'staff-a',
        staff_name: 'Stylist A',
        slots: ['2030-03-10T11:00:00+05:00', '2030-03-10T12:00:00+05:00'],
      },
      {
        staff_id: 'staff-b',
        staff_name: 'Stylist B',
        slots: ['2030-03-10T11:00:00+05:00'],
      },
    ])

    expect(slots).toEqual([
      { startAt: '2030-03-10T11:00:00+05:00', staffIds: ['staff-a', 'staff-b'] },
      { startAt: '2030-03-10T12:00:00+05:00', staffIds: ['staff-a'] },
    ])
    expect(chooseAvailableStaff(slots[0]!)).toBe('staff-a')
    expect(chooseAvailableStaff(slots[0]!, 'staff-b')).toBe('staff-b')
    expect(chooseAvailableStaff(slots[1]!, 'staff-b')).toBeUndefined()
  })
})

import type { AvailabilityEntry } from './api'

export interface AvailableSlot {
  startAt: string
  staffIds: string[]
}

export function mergeAvailableSlots(entries: AvailabilityEntry[]): AvailableSlot[] {
  const staffByTime = new Map<string, Set<string>>()
  for (const entry of entries) {
    for (const startAt of entry.slots) {
      const staffIds = staffByTime.get(startAt) ?? new Set<string>()
      staffIds.add(entry.staff_id)
      staffByTime.set(startAt, staffIds)
    }
  }

  return [...staffByTime.entries()]
    .map(([startAt, staffIds]) => ({ startAt, staffIds: [...staffIds] }))
    .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt))
}

export function chooseAvailableStaff(slot: AvailableSlot, preferredStaffId?: string): string | undefined {
  if (preferredStaffId) {
    return slot.staffIds.includes(preferredStaffId) ? preferredStaffId : undefined
  }
  return slot.staffIds[0]
}

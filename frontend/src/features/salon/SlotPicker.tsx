import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Skeleton } from '../../components/ui/Skeleton'
import { formatTime } from '../../lib/format'
import { fetchAvailability } from '../customer/api'

export interface PickedSlot {
  start_at: string
  staff_id: string
}

/** Free times for one service on one date; "any stylist" merges the per-stylist lists. */
export function SlotPicker({
  serviceId,
  staffId,
  date,
  value,
  onChange,
}: {
  serviceId: string | undefined
  staffId: string | undefined
  date: string
  value: PickedSlot | null
  onChange: (slot: PickedSlot) => void
}) {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: ['availability', 'owner', serviceId, staffId ?? 'any', date],
    queryFn: ({ signal }) =>
      fetchAvailability({ serviceId: serviceId ?? '', date, ...(staffId ? { staffId } : {}), signal }),
    enabled: Boolean(serviceId && date),
    staleTime: 0,
  })

  if (!serviceId) {
    return null
  }
  if (query.isPending) {
    return <Skeleton aria-label={t('calendarPage.loadingTimes')} className="h-16 w-full" />
  }
  if (query.isError) {
    return (
      <p className="text-sm text-bad" role="alert">
        {query.error.message}
      </p>
    )
  }
  const merged = new Map<string, string>()
  for (const entry of query.data) {
    for (const slot of entry.slots) {
      if (!merged.has(slot)) {
        merged.set(slot, entry.staff_id)
      }
    }
  }
  const slots = [...merged.entries()].sort(([a], [b]) => a.localeCompare(b))
  if (slots.length === 0) {
    return <p className="text-sm text-muted">{t('calendarPage.noTimes')}</p>
  }
  return (
    <div role="radiogroup" aria-label={t('calendarPage.time')} className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {slots.map(([slot, slotStaff]) => {
        const selected = value?.start_at === slot
        return (
          <button
            key={slot}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange({ start_at: slot, staff_id: slotStaff })}
            className={`min-h-11 rounded-card border px-2 text-sm font-medium ${selected ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface hover:bg-blush'}`}
          >
            {formatTime(slot)}
          </button>
        )
      })}
    </div>
  )
}

import type { UseQueryResult } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { SALON_TZ } from '../../config/app'
import { addCalendarDays, type AvailabilityEntry } from '../customer/api'
import { mergeAvailableSlots } from '../customer/availability'
import type { AvailableSlot } from '../customer/availability'
import { formatDate, getIntlLocale } from '../../lib/format'
import { getSalonDateKey } from '../../lib/time'
import { SlotGrid } from './SlotGrid'

interface DateTimePickerProps {
  date: string
  onDateChange: (date: string) => void
  selectedStartAt?: string
  onSelectSlot: (slot: AvailableSlot) => void
  availability: UseQueryResult<AvailabilityEntry[], Error>
  nextAvailability: UseQueryResult<string | null, Error>
}

function dateLabel(date: string, part: 'weekday' | 'day'): string {
  return new Intl.DateTimeFormat(getIntlLocale(), {
    timeZone: SALON_TZ,
    [part]: part === 'weekday' ? 'short' : 'numeric',
  }).format(new Date(`${date}T12:00:00Z`))
}

export function DateTimePicker({
  date,
  onDateChange,
  selectedStartAt,
  onSelectSlot,
  availability,
  nextAvailability,
}: DateTimePickerProps) {
  const { t } = useTranslation()
  const today = useMemo(() => getSalonDateKey(new Date()), [])
  const dates = useMemo(
    () => Array.from({ length: 14 }, (_, offset) => addCalendarDays(today, offset)),
    [today],
  )
  const slots = useMemo(
    () => mergeAvailableSlots(availability.data ?? []),
    [availability.data],
  )

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h3 className="text-sm font-semibold text-ink">{t('customer.chooseDate')}</h3>
        <div
          className="flex gap-2 overflow-x-auto pb-2"
          role="group"
          aria-label={t('customer.dateOptions')}
        >
          {dates.map((item) => {
            const selected = item === date
            return (
              <button
                key={item}
                type="button"
                aria-pressed={selected}
                aria-label={formatDate(item)}
                onClick={() => onDateChange(item)}
                className={`grid min-h-16 min-w-14 shrink-0 place-items-center rounded-card border px-2 py-2 text-center ${
                  selected
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-line bg-surface text-ink hover:bg-blush'
                }`}
              >
                <span className="text-xs">{dateLabel(item, 'weekday')}</span>
                <span className="font-semibold">{dateLabel(item, 'day')}</span>
              </button>
            )
          })}
        </div>
      </div>

      {availability.isPending ? (
        <div className="grid gap-4" aria-busy="true">
          <Skeleton className="h-5 w-32" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-11" />
            ))}
          </div>
        </div>
      ) : availability.isError ? (
        <ApiErrorState
          error={availability.error}
          onRetry={() => void availability.refetch()}
          title={t('customer.availabilityError')}
        />
      ) : slots.length > 0 ? (
        <>
          <p className="text-sm text-muted" role="status" aria-live="polite">
            {t('customer.slotsLoaded', { count: slots.length })}
          </p>
          <SlotGrid slots={slots} selectedStartAt={selectedStartAt ?? ''} onSelect={onSelectSlot} />
        </>
      ) : (
        <EmptyState
          title={t('customer.noSlotsTitle')}
          description={t('customer.noSlotsDescription', { date: formatDate(date) })}
          action={
            <div className="grid justify-items-center gap-2">
              {nextAvailability.isPending ? (
                <p className="text-sm text-muted" role="status" aria-live="polite">
                  {t('customer.searchingNextDate')}
                </p>
              ) : null}
              {nextAvailability.isError ? (
                <ApiErrorState
                  error={nextAvailability.error}
                  onRetry={() => void nextAvailability.refetch()}
                  title={t('customer.nextDateError')}
                />
              ) : null}
              <Button
                variant="secondary"
                onClick={() => onDateChange(nextAvailability.data ?? addCalendarDays(date, 1))}
              >
                {nextAvailability.data
                  ? t('customer.goToNextAvailable', { date: formatDate(nextAvailability.data) })
                  : t('customer.tryNextDay', { date: formatDate(addCalendarDays(date, 1)) })}
              </Button>
            </div>
          }
        />
      )}
    </div>
  )
}

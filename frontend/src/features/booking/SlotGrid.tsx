import { useMemo, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { formatTime, getIntlLocale } from '../../lib/format'
import { SALON_TZ } from '../../config/app'
import type { AvailableSlot } from '../customer/availability'

type SlotPeriod = 'morning' | 'afternoon' | 'evening'

interface SlotGridProps {
  slots: AvailableSlot[]
  selectedStartAt?: string
  onSelect: (slot: AvailableSlot) => void
}

function getSlotPeriod(startAt: string): SlotPeriod {
  const hourPart = new Intl.DateTimeFormat(getIntlLocale(), {
    timeZone: SALON_TZ,
    hour: '2-digit',
    hourCycle: 'h23',
  })
    .formatToParts(new Date(startAt))
    .find(({ type }) => type === 'hour')?.value
  const hour = Number(hourPart)
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
}

export function SlotGrid({ slots, selectedStartAt, onSelect }: SlotGridProps) {
  const { t, i18n } = useTranslation()
  const rootRef = useRef<HTMLDivElement>(null)
  const groups = useMemo(
    () =>
      (['morning', 'afternoon', 'evening'] as const).map((period) => ({
        period,
        slots: slots.filter((slot) => getSlotPeriod(slot.startAt) === period),
      })),
    [slots],
  )

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const horizontalDirection = i18n.dir() === 'rtl' ? -1 : 1
    const direction =
      event.key === 'ArrowRight'
        ? horizontalDirection
        : event.key === 'ArrowLeft'
          ? -horizontalDirection
          : event.key === 'ArrowDown'
            ? 1
            : event.key === 'ArrowUp'
              ? -1
              : 0
    if (direction === 0) {
      return
    }

    event.preventDefault()
    const buttons = rootRef.current?.querySelectorAll<HTMLButtonElement>('[data-slot-index]')
    if (!buttons?.length) {
      return
    }
    const nextIndex = (index + direction + buttons.length) % buttons.length
    buttons[nextIndex]?.focus()
  }

  let slotIndex = 0
  return (
    <div ref={rootRef} className="grid gap-5">
      {groups.map(({ period, slots: groupedSlots }) =>
        groupedSlots.length > 0 ? (
          <section key={period} className="grid gap-2" aria-labelledby={`slot-period-${period}`}>
            <h3 id={`slot-period-${period}`} className="text-sm font-semibold text-ink">
              {t(`customer.${period}`)}
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {groupedSlots.map((slot) => {
                const index = slotIndex
                slotIndex += 1
                const selected = slot.startAt === selectedStartAt
                return (
                  <button
                    key={slot.startAt}
                    type="button"
                    data-slot-index={index}
                    tabIndex={selected || (!selectedStartAt && index === 0) ? 0 : -1}
                    aria-label={t('customer.slotOption', { time: formatTime(slot.startAt) })}
                    aria-pressed={selected}
                    onKeyDown={(event) => moveFocus(event, index)}
                    onClick={() => onSelect(slot)}
                    className={`min-h-11 rounded-card border px-3 py-2 text-sm font-semibold transition-colors ${
                      selected
                        ? 'border-accent bg-accent text-accent-ink'
                        : 'border-line bg-surface text-ink hover:border-accent hover:bg-blush'
                    }`}
                  >
                    {formatTime(slot.startAt)}
                  </button>
                )
              })}
            </div>
          </section>
        ) : null,
      )}
    </div>
  )
}

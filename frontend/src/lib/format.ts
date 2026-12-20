import { differenceInCalendarDays, parseISO } from 'date-fns'
import i18n from '../i18n'
import { CURRENCY, SALON_TZ } from '../config/app'
import { getSalonDateKey } from './time'

export function getIntlLocale(): string {
  return i18n.language.startsWith('ur') ? 'ur-PK' : 'en-PK'
}

export function formatMoney(amount: number, locale = getIntlLocale()): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: CURRENCY,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatDate(value: string | Date, locale = getIntlLocale()): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeZone: SALON_TZ,
  }).format(parseDateValue(value))
}

export function formatShortDate(value: string | Date, locale = getIntlLocale()): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: SALON_TZ }).format(
    parseDateValue(value),
  )
}

export function formatTime(value: string | Date, locale = getIntlLocale()): string {
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: SALON_TZ,
  }).format(parseDateValue(value))
}

export function formatDateTime(value: string | Date, locale = getIntlLocale()): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: SALON_TZ,
  }).format(parseDateValue(value))
}

export function formatDuration(durationMinutes: number, locale = getIntlLocale()): string {
  const hours = Math.floor(durationMinutes / 60)
  const minutes = durationMinutes % 60
  const numberFormat = new Intl.NumberFormat(locale)

  if (hours === 0) {
    return `${numberFormat.format(minutes)} ${i18n.t('common.minutes', { lng: locale.startsWith('ur') ? 'ur' : 'en' })}`
  }
  if (minutes === 0) {
    return `${numberFormat.format(hours)} ${i18n.t('common.hours', { lng: locale.startsWith('ur') ? 'ur' : 'en' })}`
  }

  const hoursLabel = i18n.t('common.hours', { lng: locale.startsWith('ur') ? 'ur' : 'en' })
  const minutesLabel = i18n.t('common.minutes', { lng: locale.startsWith('ur') ? 'ur' : 'en' })
  return `${numberFormat.format(hours)} ${hoursLabel} ${numberFormat.format(minutes)} ${minutesLabel}`
}

export function formatRelativeDay(value: string, now: Date = new Date(), locale = getIntlLocale()): string {
  const dateKey = getSalonDateKey(value)
  const todayKey = getSalonDateKey(now)
  const days = differenceInCalendarDays(parseISO(dateKey), parseISO(todayKey))
  const relativeTime = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  return relativeTime.format(days, 'day')
}

function parseDateValue(value: string | Date): Date {
  if (value instanceof Date) {
    return value
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T12:00:00Z`)
  }
  return parseISO(value)
}

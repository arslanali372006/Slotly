import { APP_NAME } from '../config/brand'

export interface CalendarEvent {
  id: string
  startAt: string
  endAt: string
  title: string
  description: string
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

function formatUtcDate(value: string): string {
  return new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

export function createIcsContent(event: CalendarEvent, createdAt = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//' + APP_NAME + '//Customer Booking//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(event.id)}@booking`,
    `DTSTAMP:${formatUtcDate(createdAt.toISOString())}`,
    `DTSTART:${formatUtcDate(event.startAt)}`,
    `DTEND:${formatUtcDate(event.endAt)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(event.description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
  return lines.join('\r\n')
}

export function downloadIcs(event: CalendarEvent): void {
  const blob = new Blob([createIcsContent(event)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'appointment.ics'
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

import { formatInTimeZone } from 'date-fns-tz'
import { SALON_TZ } from '../config/app'

export function getSalonDateKey(value: string | Date): string {
  return formatInTimeZone(value, SALON_TZ, 'yyyy-MM-dd')
}

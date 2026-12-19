import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { authClient, bookingClient } from '../../api/client'
import { queryKeys } from '../../api/keys'

export const publicSalonSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1),
  services: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1),
      duration_min: z.number().int().positive(),
      price_pkr: z.number().int().nonnegative(),
    }),
  ),
  staff: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1),
    }),
  ),
})

export const serviceSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  duration_min: z.number().int().positive(),
  price_pkr: z.number().int().nonnegative(),
  active: z.boolean().optional(),
})

export const staffSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  branch_id: z.string().nullable().optional(),
})

export const availabilityEntrySchema = z.object({
  staff_id: z.string(),
  staff_name: z.string(),
  slots: z.array(z.string().datetime({ offset: true })),
})

export const bookingSchema = z.object({
  id: z.string(),
  service_id: z.string(),
  staff_id: z.string(),
  start_at: z.string().datetime({ offset: true }),
  end_at: z.string().datetime({ offset: true }),
  status: z.enum(['confirmed', 'checked_in', 'completed', 'cancelled', 'no_show']),
  price_pkr: z.number().int().nonnegative(),
  customer_name: z.string(),
  customer_phone: z.string(),
})

export const serviceListSchema = z.array(serviceSchema)
export const staffListSchema = z.array(staffSchema)
export const availabilitySchema = z.array(availabilityEntrySchema)
export const bookingListSchema = z.array(bookingSchema)

export type PublicSalon = z.infer<typeof publicSalonSchema>
export type SalonService = PublicSalon['services'][number]
export type SalonStaff = PublicSalon['staff'][number]
export type Service = z.infer<typeof serviceSchema>
export type Staff = z.infer<typeof staffSchema>
export type AvailabilityEntry = z.infer<typeof availabilityEntrySchema>
export type Booking = z.infer<typeof bookingSchema>

export function usePublicSalon(slug: string | undefined) {
  return useQuery({
    queryKey: queryKeys.publicSalon(slug ?? ''),
    queryFn: async ({ signal }) =>
      publicSalonSchema.parse(
        await authClient.request<unknown>(`/v1/public/salons/${encodeURIComponent(slug ?? '')}`, {
          auth: false,
          signal,
        }),
      ),
    enabled: Boolean(slug),
    staleTime: 30_000,
  })
}

export async function fetchAvailability({
  serviceId,
  date,
  staffId,
  signal,
}: {
  serviceId: string
  date: string
  staffId?: string
  signal?: AbortSignal
}): Promise<AvailabilityEntry[]> {
  return availabilitySchema.parse(
    await bookingClient.request<unknown>('/v1/availability', {
      query: { service_id: serviceId, date, ...(staffId ? { staff_id: staffId } : {}) },
      ...(signal ? { signal } : {}),
    }),
  )
}

export function useAvailability({
  slug,
  serviceId,
  date,
  staffId,
  enabled = true,
}: {
  slug: string
  serviceId: string | undefined
  date: string
  staffId?: string
  enabled?: boolean
}) {
  return useQuery({
    queryKey: queryKeys.availabilityFor(slug, serviceId ?? '', date, staffId),
    queryFn: ({ signal }) => {
      if (!serviceId) {
        throw new Error('A service must be selected before availability can be loaded.')
      }
      return fetchAvailability({
        serviceId,
        date,
        ...(staffId ? { staffId } : {}),
        signal,
      })
    },
    enabled: enabled && Boolean(serviceId && date),
    staleTime: 0,
  })
}

export function addCalendarDays(date: string, count: number): string {
  const [yearValue, monthValue, dayValue] = date.split('-')
  const year = Number(yearValue)
  const month = Number(monthValue)
  const day = Number(dayValue)
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new Error('Date must use the YYYY-MM-DD format.')
  }
  return new Date(Date.UTC(year, month - 1, day + count)).toISOString().slice(0, 10)
}

export function useNextAvailableDate({
  slug,
  serviceId,
  date,
  staffId,
  enabled = true,
}: {
  slug: string
  serviceId: string | undefined
  date: string
  staffId?: string
  enabled?: boolean
}) {
  return useQuery({
    queryKey: queryKeys.nextAvailability(slug, serviceId ?? '', date, staffId),
    queryFn: async ({ signal }): Promise<string | null> => {
      if (!serviceId) {
        return null
      }
      for (let offset = 1; offset < 14; offset += 1) {
        const nextDate = addCalendarDays(date, offset)
        const entries = await fetchAvailability({
          serviceId,
          date: nextDate,
          ...(staffId ? { staffId } : {}),
          signal,
        })
        if (entries.some((entry) => entry.slots.length > 0)) {
          return nextDate
        }
      }
      return null
    },
    enabled: enabled && Boolean(serviceId),
    staleTime: 0,
  })
}

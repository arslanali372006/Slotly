import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ApiError, bookingClient } from '../../api/client'
import { queryKeys } from '../../api/keys'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/Dialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/Tabs'
import { useToast } from '../../components/ui/Toast'
import { formatDateTime, formatDuration, formatMoney } from '../../lib/format'
import { getSalonDateKey } from '../../lib/time'
import { DateTimePicker } from '../booking/DateTimePicker'
import { chooseAvailableStaff, mergeAvailableSlots } from '../customer/availability'
import {
  bookingListSchema,
  bookingSchema,
  serviceListSchema,
  staffListSchema,
  useAvailability,
  useNextAvailableDate,
} from '../customer/api'
import type { Booking } from '../customer/api'
import { useSessionStore } from '../auth/session'

type BookingTab = 'upcoming' | 'past'

function AppointmentReschedule({
  booking,
  slug,
  pending,
  error,
  onSave,
  onSelectionChange,
}: {
  booking: Booking
  slug: string
  pending: boolean
  error: unknown
  onSave: (startAt: string, staffId: string) => void
  onSelectionChange: () => void
}) {
  const { t } = useTranslation()
  const [date, setDate] = useState(getSalonDateKey(new Date()))
  const [selectedStartAt, setSelectedStartAt] = useState('')
  const availability = useAvailability({
    slug,
    serviceId: booking.service_id,
    date,
  })
  const nextAvailability = useNextAvailableDate({
    slug,
    serviceId: booking.service_id,
    date,
    enabled: availability.isSuccess && availability.data.every(({ slots }) => slots.length === 0),
  })
  const slots = useMemo(() => mergeAvailableSlots(availability.data ?? []), [availability.data])
  const selectedSlot = slots.find(({ startAt }) => startAt === selectedStartAt)
  const staffId = selectedSlot ? chooseAvailableStaff(selectedSlot) : undefined
  const errorMessage =
    error instanceof ApiError && error.status === 409
      ? t('customer.rescheduleConflict')
      : error instanceof Error
        ? error.message
        : null

  return (
    <Card className="grid gap-4 border-accent/30 p-4 sm:p-5">
      <h3 className="font-heading text-xl font-semibold">{t('customer.rescheduleTitle')}</h3>
      {errorMessage ? (
        <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}
      <DateTimePicker
        date={date}
        onDateChange={(nextDate) => {
          setDate(nextDate)
          setSelectedStartAt('')
          onSelectionChange()
        }}
        selectedStartAt={selectedStartAt}
        onSelectSlot={(slot) => {
          setSelectedStartAt(slot.startAt)
          onSelectionChange()
        }}
        availability={availability}
        nextAvailability={nextAvailability}
      />
      <Button
        loading={pending}
        disabled={!selectedSlot || !staffId || pending}
        onClick={() => {
          if (selectedSlot && staffId) {
            onSave(selectedSlot.startAt, staffId)
          }
        }}
      >
        {t('customer.saveReschedule')}
      </Button>
    </Card>
  )
}

export default function MyBookingsPage() {
  const { t } = useTranslation()
  const { slug } = useParams()
  const toast = useToast()
  const queryClient = useQueryClient()
  const user = useSessionStore((state) => state.user)
  const tenant = useSessionStore((state) => state.tenant)
  const [tab, setTab] = useState<BookingTab>('upcoming')
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [rescheduleId, setRescheduleId] = useState<string | null>(null)
  const customerId = user?.user_id ?? ''
  const belongsToSalon = Boolean(slug && user?.role === 'customer' && tenant?.slug === slug)

  const bookingsQuery = useQuery({
    queryKey: slug ? queryKeys.customerBookings(slug, customerId) : queryKeys.bookings,
    queryFn: async ({ signal }) => {
      const [bookings, services, staff] = await Promise.all([
        bookingClient.request<unknown>('/v1/bookings', { signal }),
        bookingClient.request<unknown>('/v1/services', { signal }),
        bookingClient.request<unknown>('/v1/staff', { signal }),
      ])
      return {
        bookings: bookingListSchema.parse(bookings),
        services: serviceListSchema.parse(services),
        staff: staffListSchema.parse(staff),
      }
    },
    enabled: belongsToSalon,
    staleTime: 30_000,
  })

  const queryClientKey = slug ? queryKeys.customerBookings(slug, customerId) : queryKeys.bookings
  const invalidateCustomerData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryClientKey }),
      queryClient.invalidateQueries({ queryKey: queryKeys.availability }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
    ])
    window.setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard })
    }, 2000)
  }

  const cancelBooking = useMutation({
    mutationFn: async (bookingId: string) =>
      bookingSchema.parse(
        await bookingClient.request<unknown>(`/v1/bookings/${encodeURIComponent(bookingId)}/cancel`, {
          method: 'POST',
        }),
      ),
    onSuccess: async () => {
      setCancelId(null)
      toast({ title: t('customer.cancelSuccess'), variant: 'success' })
      await invalidateCustomerData()
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        await invalidateCustomerData()
      }
    },
  })

  const rescheduleBooking = useMutation({
    mutationFn: async ({ bookingId, startAt, staffId }: { bookingId: string; startAt: string; staffId: string }) =>
      bookingSchema.parse(
        await bookingClient.request<unknown>(
          `/v1/bookings/${encodeURIComponent(bookingId)}/reschedule`,
          { method: 'POST', body: { start_at: startAt, staff_id: staffId } },
        ),
      ),
    onSuccess: async () => {
      setRescheduleId(null)
      toast({ title: t('customer.rescheduleSuccess'), variant: 'success' })
      await invalidateCustomerData()
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        await invalidateCustomerData()
      }
    },
  })

  if (!slug) {
    return null
  }
  if (!belongsToSalon) {
    return (
      <Card className="mx-auto grid max-w-2xl gap-3">
        <h1 className="font-heading text-2xl font-semibold">{t('customer.wrongSalon')}</h1>
        <Link className="font-semibold text-accent underline" to={`/s/${slug}/login`}>
          {t('app.signIn')}
        </Link>
      </Card>
    )
  }
  if (bookingsQuery.isPending) {
    return (
      <div className="mx-auto grid max-w-4xl gap-4" aria-busy="true">
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-14 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    )
  }
  if (bookingsQuery.isError) {
    return (
      <ApiErrorState
        error={bookingsQuery.error}
        onRetry={() => void bookingsQuery.refetch()}
        title={t('customer.appointmentError')}
      />
    )
  }

  const today = getSalonDateKey(new Date())
  const tabBookings = bookingsQuery.data.bookings.filter((booking) =>
    tab === 'upcoming'
      ? getSalonDateKey(booking.start_at) >= today
      : getSalonDateKey(booking.start_at) < today,
  )
  const serviceById = new Map(bookingsQuery.data.services.map((service) => [service.id, service]))
  const staffById = new Map(bookingsQuery.data.staff.map((staff) => [staff.id, staff]))
  const activeBooking = bookingsQuery.data.bookings.find(({ id }) => id === cancelId)
  const reschedulingBooking = bookingsQuery.data.bookings.find(({ id }) => id === rescheduleId)

  return (
    <section className="mx-auto grid max-w-4xl gap-6">
      <header className="grid gap-2">
        <p className="text-sm font-semibold uppercase tracking-[0.12em] text-accent">{tenant?.name}</p>
        <h1 className="font-heading text-3xl font-semibold">{t('customer.myBookings')}</h1>
      </header>

      <Tabs value={tab} onValueChange={(value) => setTab(value === 'past' ? 'past' : 'upcoming')}>
        <TabsList aria-label={t('customer.bookingTabs')} className="w-full sm:w-fit">
          <TabsTrigger value="upcoming" className="flex-1 sm:flex-none">{t('customer.upcoming')}</TabsTrigger>
          <TabsTrigger value="past" className="flex-1 sm:flex-none">{t('customer.past')}</TabsTrigger>
        </TabsList>
        <TabsContent value={tab}>
          {tabBookings.length === 0 ? (
            <EmptyState
              title={tab === 'upcoming' ? t('customer.emptyUpcoming') : t('customer.emptyPast')}
              description={t('customer.emptyBookingsDescription')}
              action={
                <Link
                  className="inline-flex min-h-11 items-center justify-center rounded-card bg-accent px-4 py-2 text-sm font-semibold text-accent-ink"
                  to={`/s/${slug}/book`}
                >
                  {t('customer.bookFirst')}
                </Link>
              }
            />
          ) : (
            <ul className="grid gap-4">
              {tabBookings.map((booking) => {
                const service = serviceById.get(booking.service_id)
                const staff = staffById.get(booking.staff_id)
                const upcoming = getSalonDateKey(booking.start_at) >= today
                const canManage = upcoming && booking.status === 'confirmed'

                return (
                  <li key={booking.id} className="grid gap-3">
                    <Card className="grid gap-4 p-5 sm:p-6">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="grid gap-1">
                          <h2 className="font-heading text-xl font-semibold">
                            {service?.name ?? t('customer.serviceFallback')}
                          </h2>
                          <p className="text-sm text-muted">{formatDateTime(booking.start_at)}</p>
                        </div>
                        <Badge status={booking.status} />
                      </div>
                      <dl className="grid gap-2 text-sm sm:grid-cols-3">
                        <div>
                          <dt className="text-muted">{t('customer.stylist')}</dt>
                          <dd className="font-medium">{staff?.name ?? t('customer.stylistFallback')}</dd>
                        </div>
                        <div>
                          <dt className="text-muted">{t('customer.duration')}</dt>
                          <dd className="font-medium">
                            {formatDuration((Date.parse(booking.end_at) - Date.parse(booking.start_at)) / 60_000)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">{t('customer.price')}</dt>
                          <dd className="font-medium">{formatMoney(booking.price_pkr)}</dd>
                        </div>
                      </dl>
                      {canManage ? (
                        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                          <Button variant="secondary" onClick={() => setRescheduleId(
                            rescheduleId === booking.id ? null : booking.id,
                          )}>
                            {t('customer.reschedule')}
                          </Button>
                          <Button variant="destructive" onClick={() => setCancelId(booking.id)}>
                            {t('customer.cancelAppointment')}
                          </Button>
                        </div>
                      ) : null}
                    </Card>
                    {reschedulingBooking?.id === booking.id ? (
                      <AppointmentReschedule
                        key={booking.id}
                        booking={booking}
                        slug={slug}
                        pending={rescheduleBooking.isPending}
                        error={rescheduleBooking.error}
                        onSelectionChange={() => rescheduleBooking.reset()}
                        onSave={(startAt, staffId) =>
                          rescheduleBooking.mutate({ bookingId: booking.id, startAt, staffId })
                        }
                      />
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </TabsContent>
      </Tabs>

      <Dialog
        open={Boolean(activeBooking)}
        onOpenChange={(open) => {
          if (!open) {
            setCancelId(null)
            cancelBooking.reset()
          }
        }}
      >
        <DialogContent>
          <DialogTitle>{t('customer.cancelConfirmTitle')}</DialogTitle>
          <DialogDescription>{t('customer.cancelConfirmDescription')}</DialogDescription>
          {cancelBooking.error ? (
            <p className="mt-4 text-sm text-bad" role="alert">
              {cancelBooking.error instanceof ApiError && cancelBooking.error.status === 409
                ? t('customer.cancelConflict')
                : cancelBooking.error.message}
            </p>
          ) : null}
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              onClick={() => {
                setCancelId(null)
                cancelBooking.reset()
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              loading={cancelBooking.isPending}
              onClick={() => {
                if (cancelId) {
                  cancelBooking.mutate(cancelId)
                }
              }}
            >
              {t('customer.confirmCancel')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}

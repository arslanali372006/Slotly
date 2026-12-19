import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { bookingClient, ApiError } from '../../api/client'
import type { components as BookingComponents } from '../../api/schema/booking'
import { queryKeys } from '../../api/keys'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Skeleton } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { formatDate, formatDuration, formatMoney, formatTime } from '../../lib/format'
import { getSalonDateKey } from '../../lib/time'
import { downloadIcs } from '../../lib/ics'
import { useSessionStore } from '../auth/session'
import { DateTimePicker } from '../booking/DateTimePicker'
import { chooseAvailableStaff, mergeAvailableSlots } from '../customer/availability'
import { bookingSchema, useAvailability, useNextAvailableDate, usePublicSalon } from '../customer/api'
import type { Booking } from '../customer/api'

type BookingRequest = BookingComponents['schemas']['BookingIn']

function getStep(value: string | null): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 4 ? parsed : 1
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-3 last:border-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-end text-sm font-semibold text-ink">{value}</dd>
    </div>
  )
}

export default function BookingPage() {
  const { t } = useTranslation()
  const { slug } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const toast = useToast()
  const salonQuery = usePublicSalon(slug)
  const user = useSessionStore((state) => state.user)
  const tenant = useSessionStore((state) => state.tenant)
  const logout = useSessionStore((state) => state.logout)
  const [createdBooking, setCreatedBooking] = useState<Booking | null>(null)

  const step = getStep(searchParams.get('step'))
  const selectedServiceId = searchParams.get('service') ?? ''
  const selectedStylist = searchParams.get('stylist') ?? 'any'
  const selectedDate = searchParams.get('date') ?? getSalonDateKey(new Date())
  const selectedStartAt = searchParams.get('slot') ?? ''
  const salon = salonQuery.data
  const selectedService = salon?.services.find(({ id }) => id === selectedServiceId)
  const isCustomerForSalon = user?.role === 'customer' && tenant?.slug === slug
  const selectedStaffId = selectedStylist === 'any' ? undefined : selectedStylist

  const availability = useAvailability({
    slug: slug ?? '',
    serviceId: selectedService?.id,
    date: selectedDate,
    ...(selectedStaffId ? { staffId: selectedStaffId } : {}),
    enabled: Boolean(isCustomerForSalon && step >= 3),
  })
  const availableSlots = useMemo(
    () => mergeAvailableSlots(availability.data ?? []),
    [availability.data],
  )
  const nextAvailability = useNextAvailableDate({
    slug: slug ?? '',
    serviceId: selectedService?.id,
    date: selectedDate,
    ...(selectedStaffId ? { staffId: selectedStaffId } : {}),
    enabled: Boolean(
      isCustomerForSalon && step === 3 && availability.isSuccess && availableSlots.length === 0,
    ),
  })
  const selectedSlot = availableSlots.find(({ startAt }) => startAt === selectedStartAt)
  const confirmedStaffId = selectedSlot
    ? chooseAvailableStaff(selectedSlot, selectedStaffId)
    : undefined
  const confirmedStaffName = salon?.staff.find(({ id }) => id === confirmedStaffId)?.name

  const createBooking = useMutation({
    mutationFn: async (body: BookingRequest) =>
      bookingSchema.parse(await bookingClient.request<unknown>('/v1/bookings', { method: 'POST', body })),
    onSuccess: async (booking) => {
      setCreatedBooking(booking)
      toast({ title: t('customer.bookingSuccess'), variant: 'success' })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.availability }),
        queryClient.invalidateQueries({ queryKey: queryKeys.bookings }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
      ])
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard })
      }, 2000)
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        updateParams({ step: '3', slot: null })
        await queryClient.invalidateQueries({ queryKey: queryKeys.availability })
      }
    },
  })

  function updateParams(updates: Record<string, string | null>) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries(updates)) {
          if (value === null) {
            next.delete(key)
          } else {
            next.set(key, value)
          }
        }
        return next
      },
      { preventScrollReset: true },
    )
  }

  useEffect(() => {
    if (slug && step === 4 && !user) {
      const next = `${location.pathname}${location.search}`
      void navigate(`/s/${slug}/login?next=${encodeURIComponent(next)}`, { replace: true })
    }
  }, [location.pathname, location.search, navigate, slug, step, user])

  if (!slug) {
    return null
  }
  if (salonQuery.isPending) {
    return (
      <div className="mx-auto grid max-w-3xl gap-4" aria-busy="true">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  }
  if (salonQuery.isError) {
    return salonQuery.error instanceof ApiError && salonQuery.error.status === 404 ? (
      <Card className="mx-auto grid max-w-2xl gap-3">
        <h1 className="font-heading text-3xl font-semibold">{t('customer.salonNotFound')}</h1>
        <p className="text-muted">{t('customer.salonNotFoundDescription')}</p>
      </Card>
    ) : (
      <ApiErrorState error={salonQuery.error} onRetry={() => void salonQuery.refetch()} />
    )
  }

  const salonData = salonQuery.data
  if (createdBooking) {
    const serviceName =
      salonData.services.find(({ id }) => id === createdBooking.service_id)?.name ?? t('customer.serviceFallback')
    const staffName =
      salonData.staff.find(({ id }) => id === createdBooking.staff_id)?.name ?? t('customer.stylistFallback')
    return (
      <Card className="mx-auto grid max-w-2xl gap-5 p-6 sm:p-8">
        <div className="grid gap-2">
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-ok">{t('customer.bookingSuccess')}</p>
          <h1 className="font-heading text-3xl font-semibold">{salonData.name}</h1>
          <p className="text-muted">{t('customer.bookingSuccessDescription')}</p>
        </div>
        <dl className="divide-y divide-line border-y border-line">
          <SummaryRow label={t('customer.service')} value={serviceName} />
          <SummaryRow label={t('customer.stylist')} value={staffName} />
          <SummaryRow label={t('customer.date')} value={formatDate(createdBooking.start_at)} />
          <SummaryRow label={t('customer.time')} value={formatTime(createdBooking.start_at)} />
          <SummaryRow label={t('customer.duration')} value={formatDuration(
            (Date.parse(createdBooking.end_at) - Date.parse(createdBooking.start_at)) / 60_000,
          )} />
          <SummaryRow label={t('customer.price')} value={formatMoney(createdBooking.price_pkr)} />
        </dl>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button
            variant="secondary"
            onClick={() =>
              downloadIcs({
                id: createdBooking.id,
                startAt: createdBooking.start_at,
                endAt: createdBooking.end_at,
                title: `${serviceName} - ${salonData.name}`,
                description: `${t('customer.stylist')}: ${staffName}`,
              })
            }
          >
            {t('customer.calendar')}
          </Button>
          <Link
            className="inline-flex min-h-11 items-center justify-center rounded-card bg-accent px-4 py-2 text-sm font-semibold text-accent-ink"
            to={`/s/${slug}/bookings`}
          >
            {t('customer.viewBookings')}
          </Link>
          <Button variant="ghost" className="sm:col-span-2" onClick={() => void navigate(`/s/${slug}/book`)}>
            {t('customer.bookAnother')}
          </Button>
        </div>
      </Card>
    )
  }

  if (user && !isCustomerForSalon) {
    return (
      <Card className="mx-auto grid max-w-xl gap-4">
        <h1 className="font-heading text-2xl font-semibold">{t('customer.customerOnly')}</h1>
        <Button
          variant="secondary"
          onClick={() => {
            logout()
            void navigate(`/s/${slug}/login`, { replace: true })
          }}
        >
          {t('app.signOut')}
        </Button>
      </Card>
    )
  }

  if (step === 4 && !user) {
    return <div className="mx-auto max-w-3xl" aria-busy="true"><Skeleton className="h-64 w-full" /></div>
  }

  const actualStep = selectedService ? step : 1
  const stepNames = [
    t('customer.serviceStep'),
    t('customer.stylistStep'),
    t('customer.timeStep'),
    t('customer.confirmStep'),
  ]
  const showBookingError =
    createBooking.error instanceof ApiError && createBooking.error.status === 409
      ? t('customer.bookingConflict')
      : createBooking.error instanceof Error
        ? createBooking.error.message
        : null

  function selectTime(slot: { startAt: string }) {
    createBooking.reset()
    updateParams({ slot: slot.startAt })
  }

  function submitBooking() {
    if (!selectedService || !selectedSlot || !confirmedStaffId) {
      return
    }
    const body: BookingRequest = {
      service_id: selectedService.id,
      staff_id: confirmedStaffId,
      start_at: selectedSlot.startAt,
    }
    createBooking.mutate(body)
  }

  return (
    <section className="mx-auto grid max-w-3xl gap-6">
      <header className="grid gap-2">
        <p className="text-sm font-semibold uppercase tracking-[0.12em] text-accent">{salonData.name}</p>
        <h1 className="font-heading text-3xl font-semibold">{t('customer.bookAppointment')}</h1>
        <p className="text-sm text-muted">{t('customer.stepLabel', { current: actualStep })}</p>
      </header>

      <ol className="grid grid-cols-4 gap-2" aria-label={t('customer.bookingSteps')}>
        {stepNames.map((name, index) => (
          <li
            key={name}
            aria-current={actualStep === index + 1 ? 'step' : undefined}
            className={`rounded-card border px-2 py-3 text-center text-xs font-semibold sm:text-sm ${
              actualStep === index + 1 ? 'border-accent bg-blush text-ink' : 'border-line bg-surface text-muted'
            }`}
          >
            <span className="me-1">{index + 1}.</span>
            {name}
          </li>
        ))}
      </ol>

      {actualStep === 1 ? (
        <div className="grid gap-4">
          <h2 className="font-heading text-2xl font-semibold">{t('customer.chooseService')}</h2>
          {salonData.services.length === 0 ? (
            <Card className="grid gap-3">
              <p>{t('customer.noServices')}</p>
              <Link className="text-sm font-semibold text-accent underline" to={`/s/${slug}`}>
                {salonData.name}
              </Link>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {salonData.services.map((service) => {
                const selected = service.id === selectedServiceId
                return (
                  <button
                    key={service.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateParams({ service: service.id, slot: null, step: '1' })}
                    className={`grid min-h-24 gap-2 rounded-card border p-4 text-start transition-colors ${
                      selected ? 'border-accent bg-blush' : 'border-line bg-surface hover:bg-blush/60'
                    }`}
                  >
                    <span className="font-heading text-lg font-semibold">{service.name}</span>
                    <span className="flex flex-wrap justify-between gap-2 text-sm text-muted">
                      <span>{formatDuration(service.duration_min)}</span>
                      <span className="font-semibold text-ink">{formatMoney(service.price_pkr)}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          <Button
            className="w-full sm:w-fit"
            disabled={!selectedService}
            onClick={() => updateParams({ step: '2' })}
          >
            {t('customer.next')}
          </Button>
        </div>
      ) : null}

      {actualStep === 2 ? (
        <div className="grid gap-4">
          <h2 className="font-heading text-2xl font-semibold">{t('customer.chooseStylist')}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {[{ id: 'any', name: t('customer.anyStylist') }, ...salonData.staff].map((staff) => {
              const selected = selectedStylist === staff.id
              return (
                <button
                  key={staff.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateParams({ stylist: staff.id, slot: null })}
                  className={`flex min-h-14 items-center justify-between gap-3 rounded-card border px-4 py-3 text-start font-semibold ${
                    selected ? 'border-accent bg-blush' : 'border-line bg-surface hover:bg-blush/60'
                  }`}
                >
                  {staff.name}
                  {selected ? <Check aria-hidden="true" className="size-4 text-accent" /> : null}
                </button>
              )
            })}
          </div>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <Button variant="secondary" onClick={() => updateParams({ step: '1' })}>
              {t('customer.back')}
            </Button>
            <Button
              onClick={() =>
                updateParams({ step: '3', date: searchParams.get('date') ?? getSalonDateKey(new Date()) })
              }
            >
              {t('customer.next')}
            </Button>
          </div>
        </div>
      ) : null}

      {actualStep === 3 ? (
        <div className="grid gap-5">
          <h2 className="font-heading text-2xl font-semibold">{t('customer.chooseTime')}</h2>
          {!user ? (
            <Card className="grid gap-4">
              <p className="text-muted">{t('customer.signInForAvailability')}</p>
              <Link
                className="inline-flex min-h-11 w-fit items-center justify-center rounded-card bg-accent px-4 py-2 text-sm font-semibold text-accent-ink"
                to={`/s/${slug}/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`}
              >
                {t('customer.continueToLogin')}
              </Link>
            </Card>
          ) : (
            <>
              {showBookingError ? (
                <p className="rounded-card border border-warn/50 bg-warn/10 p-3 text-sm" role="alert">
                  {createBooking.error instanceof ApiError && createBooking.error.status === 409
                    ? t('customer.bookingConflict')
                    : showBookingError}
                </p>
              ) : null}
              {selectedService ? (
                <DateTimePicker
                  date={selectedDate}
                  onDateChange={(date) => updateParams({ date, slot: null })}
                  selectedStartAt={selectedStartAt}
                  onSelectSlot={selectTime}
                  availability={availability}
                  nextAvailability={nextAvailability}
                />
              ) : null}
            </>
          )}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <Button variant="secondary" onClick={() => updateParams({ step: '2' })}>
              {t('customer.back')}
            </Button>
            <Button
              disabled={!selectedStartAt}
              onClick={() => updateParams({ step: '4' })}
            >
              {t('customer.next')}
            </Button>
          </div>
        </div>
      ) : null}

      {actualStep === 4 && selectedService ? (
        <div className="grid gap-5">
          <Card className="grid gap-3">
            <h2 className="font-heading text-2xl font-semibold">{t('customer.bookingSummary')}</h2>
            <dl className="divide-y divide-line">
              <SummaryRow label={t('customer.service')} value={selectedService.name} />
              <SummaryRow
                label={t('customer.stylist')}
                value={
                  selectedStylist === 'any'
                    ? t('customer.anyStylist')
                    : salonData.staff.find(({ id }) => id === selectedStylist)?.name ?? t('customer.stylistFallback')
                }
              />
              <SummaryRow label={t('customer.date')} value={formatDate(selectedDate)} />
              <SummaryRow label={t('customer.time')} value={selectedStartAt ? formatTime(selectedStartAt) : ''} />
              <SummaryRow label={t('customer.duration')} value={formatDuration(selectedService.duration_min)} />
              <SummaryRow label={t('customer.price')} value={formatMoney(selectedService.price_pkr)} />
            </dl>
          </Card>
          {availability.isPending ? (
            <div className="grid gap-3" aria-busy="true">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : availability.isError ? (
            <ApiErrorState
              error={availability.error}
              onRetry={() => void availability.refetch()}
              title={t('customer.availabilityError')}
            />
          ) : !selectedSlot || !confirmedStaffId ? (
            <p className="text-sm text-bad" role="alert">{t('customer.bookingNotReady')}</p>
          ) : null}
          {showBookingError ? (
            <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
              {createBooking.error instanceof ApiError && createBooking.error.status === 409
                ? t('customer.bookingConflict')
                : showBookingError}
            </p>
          ) : null}
          {confirmedStaffName ? (
            <p className="text-sm text-muted">
              {t('customer.assignedStylist', { name: confirmedStaffName })}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <Button variant="secondary" onClick={() => updateParams({ step: '3' })}>
              {t('customer.back')}
            </Button>
            <Button
              loading={createBooking.isPending}
              disabled={!selectedSlot || !confirmedStaffId || createBooking.isPending}
              onClick={submitBooking}
            >
              {t('customer.confirmBooking')}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

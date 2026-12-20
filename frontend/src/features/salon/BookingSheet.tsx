import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/Dialog'
import { Input } from '../../components/ui/Input'
import { useToast } from '../../components/ui/Toast'
import { getErrorMessage } from '../../lib/errors'
import { formatDate, formatMoney, formatTime } from '../../lib/format'
import { getSalonDateKey } from '../../lib/time'
import { useBookingAction, useRescheduleBooking } from './api'
import type { Booking, BookingAction, Service, Staff } from './api'
import { SlotPicker } from './SlotPicker'
import type { PickedSlot } from './SlotPicker'

export function BookingSheet({
  booking,
  service,
  staff,
  onClose,
}: {
  booking: Booking | null
  service: Service | undefined
  staff: Staff | undefined
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const action = useBookingAction()
  const reschedule = useRescheduleBooking()
  const [mode, setMode] = useState<'view' | 'cancel' | 'move'>('view')
  const [moveDate, setMoveDate] = useState('')
  const [slot, setSlot] = useState<PickedSlot | null>(null)
  const [error, setError] = useState<string | null>(null)

  function close(): void {
    setMode('view')
    setError(null)
    setSlot(null)
    setMoveDate('')
    onClose()
  }

  async function run(kind: BookingAction): Promise<void> {
    if (!booking) {
      return
    }
    setError(null)
    try {
      await action.mutateAsync({ id: booking.id, action: kind })
      toast({ title: t('calendarPage.actionDone'), variant: 'success' })
      close()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? t('calendarPage.actionConflict') : getErrorMessage(err))
      setMode('view')
    }
  }

  async function saveMove(): Promise<void> {
    if (!booking || !slot) {
      setError(t('calendarPage.pickTime'))
      return
    }
    setError(null)
    try {
      await reschedule.mutateAsync({ id: booking.id, start_at: slot.start_at, staff_id: slot.staff_id })
      toast({ title: t('calendarPage.rescheduled'), variant: 'success' })
      close()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? t('calendarPage.taken') : getErrorMessage(err))
    }
  }

  const open = booking !== null
  const canChange = booking?.status === 'confirmed' || booking?.status === 'checked_in'
  const rows: Array<[string, string]> = booking
    ? [
        [t('calendarPage.customer'), booking.customer_name],
        [t('calendarPage.phone'), booking.customer_phone],
        [t('calendarPage.when'), `${formatDate(booking.start_at)}, ${formatTime(booking.start_at)} – ${formatTime(booking.end_at)}`],
        [t('calendarPage.service'), service?.name ?? t('calendarPage.unknownService')],
        [t('calendarPage.stylist'), staff?.name ?? t('calendarPage.unknownStylist')],
        [t('calendarPage.price'), formatMoney(booking.price_pkr)],
      ]
    : []

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : close())}>
      <DialogContent>
        <DialogTitle>{mode === 'move' ? t('calendarPage.rescheduleTitle') : t('calendarPage.booking')}</DialogTitle>
        <DialogDescription className="sr-only">{booking?.customer_name}</DialogDescription>
        {booking ? (
          <div className="mt-4 grid gap-4">
            {error ? (
              <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
                {error}
              </p>
            ) : null}
            <dl className="grid gap-2 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-end font-medium">{value}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">{t('calendarPage.status')}</dt>
                <dd>
                  <Badge status={booking.status} />
                </dd>
              </div>
            </dl>

            {mode === 'view' && canChange ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {booking.status === 'confirmed' ? (
                  <Button loading={action.isPending && action.variables?.action === 'check-in'} onClick={() => void run('check-in')}>
                    {t('calendarPage.checkIn')}
                  </Button>
                ) : null}
                <Button loading={action.isPending && action.variables?.action === 'complete'} onClick={() => void run('complete')}>
                  {t('calendarPage.complete')}
                </Button>
                {booking.status === 'confirmed' ? (
                  <>
                    <Button variant="secondary" onClick={() => void run('no-show')}>
                      {t('calendarPage.noShow')}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setMoveDate(getSalonDateKey(booking.start_at))
                        setMode('move')
                      }}
                    >
                      {t('calendarPage.reschedule')}
                    </Button>
                    <Button variant="ghost" className="text-bad sm:col-span-2" onClick={() => setMode('cancel')}>
                      {t('calendarPage.cancel')}
                    </Button>
                  </>
                ) : null}
              </div>
            ) : null}

            {mode === 'cancel' ? (
              <div className="grid gap-3 rounded-card border border-bad/40 p-3" role="alertdialog" aria-label={t('calendarPage.cancel')}>
                <p className="text-sm">{t('calendarPage.confirmCancel')}</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="destructive" loading={action.isPending} onClick={() => void run('cancel')}>
                    {t('calendarPage.yesCancel')}
                  </Button>
                  <Button variant="secondary" onClick={() => setMode('view')}>
                    {t('calendarPage.keep')}
                  </Button>
                </div>
              </div>
            ) : null}

            {mode === 'move' ? (
              <div className="grid gap-3">
                <label className="grid gap-1 text-sm font-medium">
                  {t('calendarPage.date')}
                  <Input
                    type="date"
                    min={getSalonDateKey(new Date())}
                    value={moveDate}
                    onChange={(event) => {
                      setMoveDate(event.target.value)
                      setSlot(null)
                    }}
                  />
                </label>
                <SlotPicker serviceId={booking.service_id} staffId={undefined} date={moveDate} value={slot} onChange={setSlot} />
                <div className="flex flex-wrap gap-2">
                  <Button loading={reschedule.isPending} onClick={() => void saveMove()}>
                    {t('calendarPage.saveNewTime')}
                  </Button>
                  <Button variant="secondary" onClick={() => setMode('view')}>
                    {t('common.cancel')}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

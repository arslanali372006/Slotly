import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { Button } from '../../components/ui/Button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/Dialog'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/Select'
import { useToast } from '../../components/ui/Toast'
import { getErrorMessage } from '../../lib/errors'
import { formatDuration, formatMoney } from '../../lib/format'
import { useCreateWalkIn } from './api'
import type { Service, Staff } from './api'
import { SlotPicker } from './SlotPicker'
import type { PickedSlot } from './SlotPicker'

const ANY = 'any'

export function WalkInDialog({
  open,
  onOpenChange,
  services,
  staff,
  date,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  services: Service[]
  staff: Staff[]
  date: string
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const create = useCreateWalkIn()
  const active = services.filter((service) => service.active !== false)
  const [serviceId, setServiceId] = useState<string | undefined>(active[0]?.id)
  const [staffId, setStaffId] = useState(ANY)
  const [day, setDay] = useState(date)
  const [slot, setSlot] = useState<PickedSlot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ customer_name: string; customer_phone: string }>({ defaultValues: { customer_name: '', customer_phone: '' } })

  const submit = handleSubmit(async (values) => {
    if (!slot || !serviceId) {
      setError(t('calendarPage.pickTime'))
      return
    }
    setError(null)
    try {
      await create.mutateAsync({
        service_id: serviceId,
        staff_id: slot.staff_id,
        start_at: slot.start_at,
        customer_name: values.customer_name.trim(),
        customer_phone: values.customer_phone.trim(),
      })
      toast({ title: t('calendarPage.created'), variant: 'success' })
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? t('calendarPage.taken') : getErrorMessage(err))
      setSlot(null)
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{t('calendarPage.newTitle')}</DialogTitle>
        <DialogDescription>{t('calendarPage.newDescription')}</DialogDescription>
        <form className="mt-5 grid gap-4" noValidate onSubmit={(event) => void submit(event)}>
          {error ? (
            <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
              {error}
            </p>
          ) : null}
          <FormField id="wi-name" label={t('calendarPage.customerName')} error={errors.customer_name?.message}>
            <Input
              id="wi-name"
              autoComplete="off"
              aria-invalid={Boolean(errors.customer_name)}
              {...register('customer_name', { validate: (v) => v.trim().length >= 1 || t('calendarPage.customerNameError') })}
            />
          </FormField>
          <FormField id="wi-phone" label={t('calendarPage.customerPhone')} error={errors.customer_phone?.message}>
            <Input
              id="wi-phone"
              type="tel"
              autoComplete="off"
              aria-invalid={Boolean(errors.customer_phone)}
              {...register('customer_phone', {
                validate: (v) => (v.trim().length >= 7 && v.trim().length <= 32) || t('calendarPage.customerPhoneError'),
              })}
            />
          </FormField>
          <FormField id="wi-service" label={t('calendarPage.chooseService')}>
            <Select
              value={serviceId ?? ''}
              onValueChange={(value) => {
                setServiceId(value)
                setSlot(null)
              }}
            >
              <SelectTrigger id="wi-service">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {active.map((service) => (
                  <SelectItem key={service.id} value={service.id}>
                    {service.name} · {formatDuration(service.duration_min)} · {formatMoney(service.price_pkr)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="wi-staff" label={t('calendarPage.chooseStylist')}>
            <Select
              value={staffId}
              onValueChange={(value) => {
                setStaffId(value)
                setSlot(null)
              }}
            >
              <SelectTrigger id="wi-staff">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>{t('calendarPage.anyStylist')}</SelectItem>
                {staff.map((member) => (
                  <SelectItem key={member.id} value={member.id}>
                    {member.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="wi-date" label={t('calendarPage.date')}>
            <Input
              id="wi-date"
              type="date"
              value={day}
              onChange={(event) => {
                setDay(event.target.value)
                setSlot(null)
              }}
            />
          </FormField>
          <SlotPicker serviceId={serviceId} staffId={staffId === ANY ? undefined : staffId} date={day} value={slot} onChange={setSlot} />
          <Button type="submit" loading={create.isPending}>
            {t('calendarPage.createBooking')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

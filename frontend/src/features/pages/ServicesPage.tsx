import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/Dialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { Skeleton } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { formatDuration, formatMoney } from '../../lib/format'
import { getErrorMessage } from '../../lib/errors'
import { useCreateService, useServices, useUpdateService } from '../salon/api'
import type { Service } from '../salon/api'

interface ServiceFields {
  name: string
  duration_min: string
  price_pkr: string
}

function ServiceDialog({
  service,
  open,
  onOpenChange,
}: {
  service: Service | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const create = useCreateService()
  const update = useUpdateService()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ServiceFields>({
    defaultValues: {
      name: service?.name ?? '',
      duration_min: String(service?.duration_min ?? 45),
      price_pkr: String(service?.price_pkr ?? ''),
    },
  })
  const busy = create.isPending || update.isPending

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const body = {
      name: values.name.trim(),
      duration_min: Number(values.duration_min),
      price_pkr: Number(values.price_pkr),
    }
    try {
      if (service) {
        await update.mutateAsync({ id: service.id, ...body })
        toast({ title: t('servicesPage.updated'), variant: 'success' })
      } else {
        await create.mutateAsync(body)
        toast({ title: t('servicesPage.created'), variant: 'success' })
      }
      onOpenChange(false)
    } catch (error) {
      setFormError(getErrorMessage(error))
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{service ? t('servicesPage.editTitle') : t('servicesPage.addTitle')}</DialogTitle>
        <DialogDescription className="sr-only">{t('servicesPage.description')}</DialogDescription>
        <form className="mt-5 grid gap-4" noValidate onSubmit={(event) => void submit(event)}>
          {formError ? (
            <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
              {formError}
            </p>
          ) : null}
          <FormField id="svc-name" label={t('servicesPage.name')} error={errors.name?.message}>
            <Input
              id="svc-name"
              aria-invalid={Boolean(errors.name)}
              {...register('name', {
                validate: (value) => (value.trim().length >= 1 && value.trim().length <= 80) || t('servicesPage.nameError'),
              })}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="svc-duration" label={t('servicesPage.duration')} error={errors.duration_min?.message}>
              <Input
                id="svc-duration"
                inputMode="numeric"
                aria-invalid={Boolean(errors.duration_min)}
                {...register('duration_min', {
                  validate: (value) =>
                    (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 600) || t('servicesPage.durationError'),
                })}
              />
            </FormField>
            <FormField id="svc-price" label={t('servicesPage.price')} error={errors.price_pkr?.message}>
              <Input
                id="svc-price"
                inputMode="numeric"
                aria-invalid={Boolean(errors.price_pkr)}
                {...register('price_pkr', {
                  validate: (value) => /^\d+$/.test(value) || t('servicesPage.priceError'),
                })}
              />
            </FormField>
          </div>
          <Button type="submit" loading={busy}>
            {t('common.save')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function ServicesPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const query = useServices()
  const update = useUpdateService()
  const [editing, setEditing] = useState<Service | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  function openDialog(service: Service | null): void {
    setEditing(service)
    setDialogOpen(true)
  }

  async function toggle(service: Service): Promise<void> {
    try {
      await update.mutateAsync({ id: service.id, active: service.active === false })
    } catch (error) {
      toast({ title: getErrorMessage(error), variant: 'error' })
    }
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid max-w-prose gap-1">
          <h1 className="font-heading text-3xl font-semibold">{t('servicesPage.title')}</h1>
          <p className="text-sm text-muted">{t('servicesPage.description')}</p>
        </div>
        <Button onClick={() => openDialog(null)}>
          <Plus aria-hidden="true" className="size-4" />
          {t('servicesPage.add')}
        </Button>
      </header>

      {query.isPending ? (
        <div className="grid gap-3" aria-busy="true">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} title={t('common.loadError')} />
      ) : query.data.length === 0 ? (
        <EmptyState
          title={t('servicesPage.emptyTitle')}
          description={t('servicesPage.emptyDescription')}
          action={<Button onClick={() => openDialog(null)}>{t('servicesPage.add')}</Button>}
        />
      ) : (
        <ul className="grid gap-3" aria-label={t('servicesPage.listLabel')}>
          {query.data.map((service) => {
            const paused = service.active === false
            return (
              <li key={service.id}>
                <Card className={`flex flex-wrap items-center justify-between gap-3 ${paused ? 'bg-bg' : ''}`}>
                  <div className="grid gap-1">
                    <h2 className={`font-heading text-lg font-semibold ${paused ? 'text-muted' : ''}`}>
                      {service.name}
                    </h2>
                    <p className="text-sm text-muted">
                      {formatDuration(service.duration_min)} · {formatMoney(service.price_pkr)}
                    </p>
                    {paused ? <p className="text-xs font-semibold text-warn">{t('servicesPage.paused')}</p> : null}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => openDialog(service)}>
                      <Pencil aria-hidden="true" className="size-4" />
                      {t('common.edit')}
                      <span className="sr-only"> {service.name}</span>
                    </Button>
                    <Button variant="ghost" loading={update.isPending && update.variables?.id === service.id} onClick={() => void toggle(service)}>
                      {paused ? t('servicesPage.resume') : t('servicesPage.pause')}
                      <span className="sr-only"> {service.name}</span>
                    </Button>
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
      {dialogOpen ? (
        <ServiceDialog key={editing?.id ?? 'new'} service={editing} open={dialogOpen} onOpenChange={setDialogOpen} />
      ) : null}
    </div>
  )
}

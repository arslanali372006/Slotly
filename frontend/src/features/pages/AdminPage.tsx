import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { authClient, billingClient } from '../../api/client'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/Dialog'
import { Input } from '../../components/ui/Input'
import { Skeleton } from '../../components/ui/Skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/Table'
import { useToast } from '../../components/ui/Toast'
import { getErrorMessage } from '../../lib/errors'
import { formatMoney } from '../../lib/format'
import { monthStart } from '../../lib/range'
import { getSalonDateKey } from '../../lib/time'

interface OperatorTenant {
  id: string
  slug: string
  name: string
  plan: string
  status: string
  in_trial: boolean
  bookings_this_month: number
  messages_this_month: number
  allowance: number
}
interface Summary {
  active_tenants: number
  monthly_recurring_revenue_pkr: number
  queue: { pending: number; dead: number; done: number; oldest_pending_age_s: number | null }
}
interface DeadLetter {
  id: string
  event_id: string
  tenant_id: string
  consumer: string
  attempts: number
  last_error: string | null
}

export default function AdminPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const client = useQueryClient()
  const summary = useQuery({ queryKey: ['op', 'summary'], queryFn: ({ signal }) => billingClient.request<Summary>('/v1/operator/summary', { signal }), refetchInterval: 15_000 })
  const tenants = useQuery({ queryKey: ['op', 'tenants'], queryFn: ({ signal }) => billingClient.request<OperatorTenant[]>('/v1/operator/tenants', { signal }) })
  const dead = useQuery({ queryKey: ['op', 'dead'], queryFn: ({ signal }) => billingClient.request<DeadLetter[]>('/v1/operator/dead-letters', { signal }), refetchInterval: 15_000 })
  const [month, setMonth] = useState(monthStart(getSalonDateKey(new Date())))
  const [toDelete, setToDelete] = useState<OperatorTenant | null>(null)

  const run = useMutation({
    mutationFn: () => billingClient.request<{ month: string; created: number }>('/v1/operator/invoices/run', { method: 'POST', query: { month } }),
    onSuccess: (result) => toast({ title: t('adminPage.invoicesCreated', { count: result.created, month: result.month }), variant: 'success' }),
    onError: (error) => toast({ title: getErrorMessage(error), variant: 'error' }),
  })
  const remove = useMutation({
    mutationFn: (id: string) => authClient.request(`/v1/operator/tenants/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast({ title: t('adminPage.deleted'), variant: 'success' })
      setToDelete(null)
      void client.invalidateQueries({ queryKey: ['op'] })
    },
    onError: (error) => toast({ title: getErrorMessage(error), variant: 'error' }),
  })

  return (
    <div className="grid gap-8">
      <h1 className="font-heading text-3xl font-semibold">{t('adminPage.title')}</h1>

      {summary.isError ? (
        <ApiErrorState error={summary.error} onRetry={() => void summary.refetch()} title={t('common.loadError')} />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {summary.data ? (
            <>
              <Card className="p-4">
                <p className="text-sm text-muted">{t('adminPage.activeSalons')}</p>
                <p className="font-heading text-3xl font-semibold">{summary.data.active_tenants}</p>
              </Card>
              <Card className="p-4">
                <p className="text-sm text-muted">{t('adminPage.mrr')}</p>
                <p className="font-heading text-3xl font-semibold">{formatMoney(summary.data.monthly_recurring_revenue_pkr)}</p>
              </Card>
              <Card className="p-4">
                <p className="text-sm text-muted">{t('adminPage.queuePending')}</p>
                <p className="font-heading text-3xl font-semibold">{summary.data.queue.pending}</p>
                {summary.data.queue.oldest_pending_age_s != null ? (
                  <p className="text-xs text-muted">{t('adminPage.oldest', { seconds: Math.round(summary.data.queue.oldest_pending_age_s) })}</p>
                ) : null}
              </Card>
              <Card className={`p-4 ${summary.data.queue.dead > 0 ? 'border-bad/50' : ''}`}>
                <p className="text-sm text-muted">{t('adminPage.queueDead')}</p>
                <p className="font-heading text-3xl font-semibold">{summary.data.queue.dead}</p>
              </Card>
            </>
          ) : (
            Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 w-full" />)
          )}
        </div>
      )}

      <section className="grid gap-3">
        <h2 className="font-heading text-xl font-semibold">{t('adminPage.salons')}</h2>
        {tenants.isError ? (
          <ApiErrorState error={tenants.error} onRetry={() => void tenants.refetch()} title={t('common.loadError')} />
        ) : !tenants.data ? (
          <Skeleton className="h-32 w-full" />
        ) : tenants.data.length === 0 ? (
          <Card className="text-sm text-muted">{t('adminPage.noSalons')}</Card>
        ) : (
          <Table>
            <caption className="sr-only">{t('adminPage.salons')}</caption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('adminPage.salon')}</TableHead>
                <TableHead>{t('adminPage.plan')}</TableHead>
                <TableHead>{t('adminPage.status')}</TableHead>
                <TableHead>{t('adminPage.bookingsMonth')}</TableHead>
                <TableHead>{t('adminPage.messagesMonth')}</TableHead>
                <TableHead>
                  <span className="sr-only">{t('common.actions')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tenants.data.map((tenant) => (
                <TableRow key={tenant.id}>
                  <TableCell>
                    <span className="font-medium">{tenant.name}</span>
                    <span className="block text-xs text-muted" dir="ltr">/s/{tenant.slug}</span>
                  </TableCell>
                  <TableCell>
                    {t(`plans.${tenant.plan}`, { defaultValue: tenant.plan })}
                    {tenant.in_trial ? <span className="block text-xs text-muted">{t('adminPage.inTrial')}</span> : null}
                  </TableCell>
                  <TableCell>{tenant.status}</TableCell>
                  <TableCell>{tenant.bookings_this_month}</TableCell>
                  <TableCell>
                    {tenant.messages_this_month} / {tenant.allowance}
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" className="text-bad" onClick={() => setToDelete(tenant)}>
                      {t('adminPage.deleteSalon')}
                      <span className="sr-only"> {tenant.name}</span>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="font-heading text-xl font-semibold">{t('adminPage.deadLetters')}</h2>
        {dead.isError ? (
          <ApiErrorState error={dead.error} onRetry={() => void dead.refetch()} title={t('common.loadError')} />
        ) : !dead.data ? (
          <Skeleton className="h-16 w-full" />
        ) : dead.data.length === 0 ? (
          <Card className="text-sm text-muted">{t('adminPage.noDead')}</Card>
        ) : (
          <Table>
            <caption className="sr-only">{t('adminPage.deadLetters')}</caption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('adminPage.consumer')}</TableHead>
                <TableHead>{t('adminPage.attempts')}</TableHead>
                <TableHead>{t('adminPage.lastError')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dead.data.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.consumer}</TableCell>
                  <TableCell>{row.attempts}</TableCell>
                  <TableCell className="max-w-xs break-words text-xs">{row.last_error}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <Card className="grid max-w-xl gap-3">
        <h2 className="font-heading text-xl font-semibold">{t('adminPage.invoicesTitle')}</h2>
        <p className="text-sm text-muted">{t('adminPage.invoicesDescription')}</p>
        <label className="grid gap-1 text-sm font-medium">
          {t('adminPage.invoiceMonth')}
          <Input type="date" value={month} onChange={(event) => setMonth(event.target.value)} className="max-w-48" />
        </label>
        <div>
          <Button loading={run.isPending} disabled={!month} onClick={() => run.mutate()}>
            {t('adminPage.runInvoices')}
          </Button>
        </div>
      </Card>

      <Dialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <DialogContent>
          <DialogTitle>{t('adminPage.deleteTitle', { name: toDelete?.name ?? '' })}</DialogTitle>
          <DialogDescription>{t('adminPage.deleteBody')}</DialogDescription>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="destructive" loading={remove.isPending} onClick={() => toDelete && remove.mutate(toDelete.id)}>
              {t('adminPage.deleteSalon')}
            </Button>
            <Button variant="secondary" onClick={() => setToDelete(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

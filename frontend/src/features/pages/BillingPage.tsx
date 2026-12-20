import { useTranslation } from 'react-i18next'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Skeleton } from '../../components/ui/Skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/Table'
import { PLANS } from '../../config/plans'
import type { PlanId } from '../../config/plans'
import { formatDate, formatMoney } from '../../lib/format'
import { monthStart } from '../../lib/range'
import { getSalonDateKey } from '../../lib/time'
import { useSessionStore } from '../auth/session'
import { useInvoices, useMessageUsage } from '../salon/api'

export default function BillingPage() {
  const { t } = useTranslation()
  const tenant = useSessionStore((state) => state.tenant)
  const invoices = useInvoices()
  const month = monthStart(getSalonDateKey(new Date()))
  const usage = useMessageUsage(month)
  const plan = PLANS.find((item) => item.id === (tenant?.plan as PlanId | undefined))
  const used = usage.data?.total ?? 0
  const allowance = usage.data?.allowance ?? plan?.messages ?? 0
  const share = allowance > 0 ? Math.min(100, Math.round((used / allowance) * 100)) : 0

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <h1 className="font-heading text-3xl font-semibold">{t('billingPage.title')}</h1>

      <Card className="grid gap-2">
        <h2 className="text-sm text-muted">{t('billingPage.plan')}</h2>
        <p className="font-heading text-2xl font-semibold">{tenant ? t(`plans.${tenant.plan}`) : '…'}</p>
        {plan ? <p>{t('billingPage.perMonth', { price: formatMoney(plan.pricePkr) })}</p> : null}
        {tenant?.trial_until ? <p className="text-sm text-muted">{t('billingPage.trialUntil', { date: formatDate(tenant.trial_until) })}</p> : null}
        <p className="mt-1 text-sm text-muted">{t('billingPage.payNote')}</p>
      </Card>

      <Card className="grid gap-3">
        <h2 className="font-heading text-xl font-semibold">{t('billingPage.messages')}</h2>
        {usage.isError ? (
          <ApiErrorState error={usage.error} onRetry={() => void usage.refetch()} title={t('common.loadError')} />
        ) : usage.isPending ? (
          <Skeleton className="h-12 w-full" />
        ) : (
          <>
            <p className="text-sm">{t('billingPage.messagesUsed', { used, allowance })}</p>
            <div
              role="progressbar"
              aria-label={t('billingPage.usageMeter')}
              aria-valuemin={0}
              aria-valuemax={allowance}
              aria-valuenow={Math.min(used, allowance)}
              className="h-3 overflow-hidden rounded-chip bg-blush"
            >
              <div className={`h-full ${usage.data.over_allowance > 0 ? 'bg-bad' : 'bg-accent'}`} style={{ width: `${share}%` }} />
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
              {(['whatsapp', 'sms', 'email'] as const).map((channel) => (
                <li key={channel}>
                  {t(`billingPage.${channel}`)}: {usage.data.by_channel[channel] ?? 0}
                </li>
              ))}
            </ul>
            {usage.data.over_allowance > 0 ? (
              <p className="text-sm font-medium text-bad">{t('billingPage.overAllowance', { count: usage.data.over_allowance })}</p>
            ) : null}
          </>
        )}
      </Card>

      <section className="grid gap-3">
        <h2 className="font-heading text-xl font-semibold">{t('billingPage.invoices')}</h2>
        {invoices.isError ? (
          <ApiErrorState error={invoices.error} onRetry={() => void invoices.refetch()} title={t('common.loadError')} />
        ) : invoices.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : invoices.data.length === 0 ? (
          <Card className="text-sm text-muted">{t('billingPage.noInvoices')}</Card>
        ) : (
          <Table>
            <caption className="sr-only">{t('billingPage.invoices')}</caption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('billingPage.period')}</TableHead>
                <TableHead>{t('billingPage.plan')}</TableHead>
                <TableHead>{t('billingPage.amount')}</TableHead>
                <TableHead>{t('billingPage.status')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.data.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell>{formatDate(invoice.period)}</TableCell>
                  <TableCell>{t(`plans.${invoice.plan}`, { defaultValue: invoice.plan })}</TableCell>
                  <TableCell>{formatMoney(invoice.amount_pkr)}</TableCell>
                  <TableCell>
                    <Badge status={invoice.status} />
                    {invoice.paid_at ? <span className="ms-2 text-xs text-muted">{t('billingPage.paidOn', { date: formatDate(invoice.paid_at) })}</span> : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  )
}

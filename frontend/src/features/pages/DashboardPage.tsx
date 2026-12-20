import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Skeleton } from '../../components/ui/Skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/Table'
import { formatDate, formatMoney } from '../../lib/format'
import { presetRange } from '../../lib/range'
import type { RangePreset } from '../../lib/range'
import { getSalonDateKey } from '../../lib/time'
import { useSessionStore } from '../auth/session'
import { useDashboard } from '../salon/api'
import { Checklist } from '../salon/Checklist'
import { ShareLinkCard } from '../salon/ShareLinkCard'

const DashboardChart = lazy(() => import('../salon/DashboardChart'))
const PRESETS: RangePreset[] = ['today', 'last7', 'thisMonth', 'lastMonth']

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="grid gap-1 p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="font-heading text-3xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </Card>
  )
}

const percent = (fraction: number): string => `${Math.round(fraction * 100)}%`

export default function DashboardPage() {
  const { t } = useTranslation()
  const tenant = useSessionStore((state) => state.tenant)
  const role = useSessionStore((state) => state.user?.role)
  const [preset, setPreset] = useState<RangePreset>('last7')
  const range = presetRange(preset, getSalonDateKey(new Date()))
  const query = useDashboard(range.from, range.to)
  const data = query.data

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <h1 className="font-heading text-3xl font-semibold">{t('dashboardPage.title')}</h1>
      {role === 'owner' ? <Checklist /> : null}
      {tenant && role === 'owner' ? <ShareLinkCard slug={tenant.slug} /> : null}

      <div role="group" aria-label={t('dashboardPage.range')} className="flex flex-wrap gap-2">
        {PRESETS.map((item) => (
          <Button
            key={item}
            variant={item === preset ? 'primary' : 'secondary'}
            aria-pressed={item === preset}
            onClick={() => setPreset(item)}
          >
            {t(`dashboardPage.${item}`)}
          </Button>
        ))}
      </div>

      {query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} title={t('common.loadError')} />
      ) : !data ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-busy="true">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi label={t('dashboardPage.bookings')} value={String(data.bookings)} hint={t('dashboardPage.bookingsHint', { count: data.cancelled })} />
            <Kpi label={t('dashboardPage.revenue')} value={formatMoney(data.revenue_pkr)} hint={t('dashboardPage.revenueHint')} />
            <Kpi label={t('dashboardPage.completed')} value={String(data.completed)} />
            <Kpi label={t('dashboardPage.noShowRate')} value={percent(data.no_show_rate)} hint={t('dashboardPage.noShowHint', { count: data.no_shows })} />
            <Kpi label={t('dashboardPage.utilisation')} value={percent(data.utilisation)} hint={t('dashboardPage.utilisationHint')} />
          </div>
          {data.bookings === 0 ? (
            <Card className="py-8 text-center text-muted">{t('dashboardPage.noData')}</Card>
          ) : (
            <>
              <Card>
                <Suspense fallback={<Skeleton className="h-56 w-full" />}>
                  <DashboardChart data={data.per_day} />
                </Suspense>
              </Card>
              <Table>
                <caption className="sr-only">{t('dashboardPage.tableCaption')}</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('dashboardPage.day')}</TableHead>
                    <TableHead>{t('dashboardPage.bookings')}</TableHead>
                    <TableHead>{t('dashboardPage.completed')}</TableHead>
                    <TableHead>{t('dashboardPage.cancelled')}</TableHead>
                    <TableHead>{t('dashboardPage.noShows')}</TableHead>
                    <TableHead>{t('dashboardPage.revenue')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.per_day.map((row) => (
                    <TableRow key={row.day}>
                      <TableCell>{formatDate(row.day)}</TableCell>
                      <TableCell>{row.bookings}</TableCell>
                      <TableCell>{row.completed}</TableCell>
                      <TableCell>{row.cancelled}</TableCell>
                      <TableCell>{row.no_shows}</TableCell>
                      <TableCell>{formatMoney(row.revenue_pkr)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
          <p className="text-xs text-muted">{t('dashboardPage.freshness')}</p>
        </>
      )}
    </div>
  )
}

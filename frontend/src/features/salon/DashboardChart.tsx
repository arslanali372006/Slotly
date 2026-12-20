import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useTranslation } from 'react-i18next'
import { formatMoney, formatShortDate } from '../../lib/format'
import type { DashboardData } from './api'


export default function DashboardChart({ data }: { data: DashboardData['per_day'] }) {
  const { t } = useTranslation()
  const rows = data.map((row) => ({ ...row, label: formatShortDate(row.day) }))
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <figure className="grid gap-2" aria-label={t('dashboardPage.chartBookings')}>
        <figcaption className="text-sm font-semibold">{t('dashboardPage.chartBookings')}</figcaption>
        <div className="h-56" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar isAnimationActive={false} dataKey="bookings" name={t('dashboardPage.bookings')} fill="var(--accent)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </figure>
      <figure className="grid gap-2" aria-label={t('dashboardPage.chartRevenue')}>
        <figcaption className="text-sm font-semibold">{t('dashboardPage.chartRevenue')}</figcaption>
        <div className="h-56" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 11 }} width={48} />
              <Tooltip formatter={(value) => formatMoney(Number(value))} />
              <Line type="monotone" dataKey="revenue_pkr" name={t('dashboardPage.revenue')} stroke="var(--ok)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </figure>
    </div>
  )
}

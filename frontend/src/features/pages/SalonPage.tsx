import { ArrowUpRight, Clock3, UserRound } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { formatDuration, formatMoney } from '../../lib/format'
import { usePublicSalon } from '../customer/api'

export default function SalonPage() {
  const { slug } = useParams()
  const { t, i18n } = useTranslation()
  const salonQuery = usePublicSalon(slug)

  if (salonQuery.isPending) {
    return (
      <div className="mx-auto grid max-w-5xl gap-5" aria-busy="true">
        <Skeleton className="h-52 rounded-sheet" />
        <Skeleton className="h-8 w-1/3" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      </div>
    )
  }

  if (salonQuery.isError) {
    if (salonQuery.error instanceof ApiError && salonQuery.error.status === 404) {
      return (
        <Card className="mx-auto grid max-w-2xl gap-3">
          <h1 className="font-heading text-3xl font-semibold">{t('customer.salonNotFound')}</h1>
          <p className="text-muted">{t('customer.salonNotFoundDescription')}</p>
        </Card>
      )
    }
    return <ApiErrorState error={salonQuery.error} onRetry={() => void salonQuery.refetch()} />
  }

  const salon = salonQuery.data
  const bookingPath = `/s/${encodeURIComponent(salon.slug)}/book`

  return (
    <div className="mx-auto grid max-w-5xl gap-10 sm:gap-14">
      <section className="relative grid min-h-[22rem] content-end overflow-hidden rounded-sheet border border-line bg-surface px-6 py-8 shadow-soft sm:min-h-[25rem] sm:px-10 sm:py-10">
        <div className="absolute inset-0 bg-blush/60" aria-hidden="true" />
        <div className="relative z-10 grid max-w-2xl gap-5">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-accent">
            {t('customer.salonPageKicker')}
          </p>
          <h1 className="font-heading text-4xl font-semibold leading-tight text-ink sm:text-6xl">
            {salon.name}
          </h1>
          <Link
            to={bookingPath}
            className="inline-flex min-h-12 w-fit items-center gap-2 rounded-card bg-accent px-5 py-3 text-sm font-semibold text-accent-ink transition-colors hover:bg-accent/90"
          >
            {t('customer.bookAppointment')}
            <ArrowUpRight
              aria-hidden="true"
              className={`size-4 ${i18n.dir() === 'rtl' ? 'rotate-[-90deg]' : ''}`}
            />
          </Link>
        </div>
      </section>

      <section className="grid gap-4" aria-labelledby="salon-services-title">
        <div className="grid gap-1">
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-accent">{salon.name}</p>
          <h2 id="salon-services-title" className="font-heading text-3xl font-semibold">
            {t('customer.services')}
          </h2>
        </div>
        {salon.services.length === 0 ? (
          <EmptyState title={t('customer.services')} description={t('customer.noServices')} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {salon.services.map((service) => (
              <Card key={service.id} className="grid gap-4 p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-heading text-xl font-semibold">{service.name}</h3>
                  <p className="shrink-0 font-semibold text-accent">{formatMoney(service.price_pkr)}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="inline-flex items-center gap-2 text-sm text-muted">
                    <Clock3 aria-hidden="true" className="size-4" />
                    <span>{formatDuration(service.duration_min)}</span>
                  </p>
                  <Link
                    className="inline-flex min-h-11 items-center gap-2 rounded-card px-3 text-sm font-semibold text-accent hover:bg-blush"
                    to={`${bookingPath}?service=${encodeURIComponent(service.id)}`}
                  >
                    {t('customer.bookAppointment')}
                    <ArrowUpRight aria-hidden="true" className="size-4" />
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-4" aria-labelledby="salon-team-title">
        <h2 id="salon-team-title" className="font-heading text-3xl font-semibold">
          {t('customer.team')}
        </h2>
        {salon.staff.length === 0 ? (
          <p className="text-sm text-muted">{t('customer.noStaff')}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {salon.staff.map((staff) => (
              <li key={staff.id}>
                <Card className="flex items-center gap-3 p-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-blush text-accent">
                    <UserRound aria-hidden="true" className="size-5" />
                  </span>
                  <span className="font-medium">{staff.name}</span>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

    </div>
  )
}

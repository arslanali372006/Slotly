import { CalendarCheck, ChartNoAxesCombined, MessageCircle, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Card } from '../../components/ui/Card'
import { APP_NAME } from '../../config/brand'
import { PLANS } from '../../config/plans'
import { formatMoney } from '../../lib/format'

const features = [
  { key: 'f1', icon: CalendarCheck },
  { key: 'f2', icon: ShieldCheck },
  { key: 'f3', icon: MessageCircle },
  { key: 'f4', icon: ChartNoAxesCombined },
] as const

export default function HomePage() {
  const { t } = useTranslation()
  return (
    <div className="grid gap-16 py-6 sm:py-10">
      <section className="mx-auto grid max-w-3xl gap-6 text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent">{t('home.kicker')}</p>
        <h1 className="font-heading text-4xl font-semibold leading-tight text-ink sm:text-6xl">{t('home.title')}</h1>
        <p className="mx-auto max-w-xl text-lg text-muted">{t('home.subtitle')}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            className="inline-flex min-h-11 items-center rounded-card bg-accent px-5 py-2 text-sm font-semibold text-accent-ink hover:bg-accent/90"
            to="/signup"
          >
            {t('home.start')}
          </Link>
          <Link
            className="inline-flex min-h-11 items-center rounded-card border border-line bg-surface px-5 py-2 text-sm font-semibold text-ink hover:bg-blush"
            to="/login"
          >
            {t('home.haveAccount')}
          </Link>
        </div>
        <p className="text-sm text-muted">{t('home.customerHint')}</p>
      </section>

      <section aria-labelledby="features" className="grid gap-6">
        <h2 id="features" className="text-center font-heading text-3xl font-semibold">
          {t('home.featuresTitle')}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {features.map(({ key, icon: Icon }) => (
            <li key={key}>
              <Card className="grid h-full gap-2">
                <Icon aria-hidden="true" className="size-6 text-accent" />
                <h3 className="font-heading text-xl font-semibold">{t(`home.${key}Title`)}</h3>
                <p className="text-sm text-muted">{t(`home.${key}Body`)}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="pricing" className="grid gap-6">
        <div className="grid gap-1 text-center">
          <h2 id="pricing" className="font-heading text-3xl font-semibold">
            {t('home.pricingTitle')}
          </h2>
          <p className="text-sm text-muted">{t('home.pricingNote')}</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-3">
          {PLANS.map((plan) => (
            <li key={plan.id}>
              <Card className="grid h-full gap-1 text-center">
                <h3 className="font-heading text-xl font-semibold">{t(`plans.${plan.id}`)}</h3>
                <p className="text-2xl font-semibold">{formatMoney(plan.pricePkr)}</p>
                <p className="text-xs text-muted">{t('plans.perMonth')}</p>
                <p className="mt-2 text-sm">{t('plans.messages', { count: plan.messages })}</p>
                <p className="text-sm font-medium text-accent">{t('plans.firstMonthFree')}</p>
              </Card>
            </li>
          ))}
        </ul>
        <p className="text-center text-sm text-muted">
          {APP_NAME} · {t('home.urdu')}
        </p>
      </section>
    </div>
  )
}

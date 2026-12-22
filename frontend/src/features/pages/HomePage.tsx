import { SchedulePreview } from "./SchedulePreview"
import { ArrowRight, CalendarCheck, ChartNoAxesCombined, MessageCircle, ShieldCheck } from 'lucide-react'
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
    <div className="grid gap-16 pb-8 lg:gap-24">
      <section className="grid items-center gap-9 lg:grid-cols-2 lg:gap-14">
        <div className="grid justify-items-start gap-5">
          <p className="rounded-full bg-blush px-4 py-2 text-xs font-semibold uppercase ltr:tracking-[0.12em] text-accent">{t('home.kicker')}</p>
          <h1 className="font-heading text-balance text-5xl font-semibold leading-[1.06] text-ink ltr:tracking-tight sm:text-6xl xl:text-[4.5rem]">{t('home.title')}</h1>
          <p className="max-w-lg text-lg leading-relaxed text-muted">{t('home.subtitle')}</p>
          <div className="flex flex-wrap pt-2 gap-3">
            <Link
              className="inline-flex min-h-12 items-center justify-center gap-3 rounded-full transition-colors bg-accent px-5 py-2 text-sm font-semibold text-accent-ink shadow-soft hover:bg-[#421b39]"
              to="/signup"
            >
              {t('home.start')} <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
            </Link>
            <Link
              className="inline-flex min-h-12 items-center justify-center gap-3 rounded-full transition-colors border border-line bg-surface px-5 py-2 text-sm font-semibold text-ink hover:bg-blush"
              to="/login"
            >
              {t('home.haveAccount')}
            </Link>
          </div>
          <p className="text-sm text-muted">{t('home.customerHint')}</p>
        </div>
        <SchedulePreview />
      </section>

      <section aria-labelledby="features" className="grid gap-6">
        <h2 id="features" className="text-center font-heading text-3xl font-semibold sm:text-4xl">
          {t('home.featuresTitle')}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ key, icon: Icon }) => (
            <li key={key}>
              <Card className="flex h-full flex-col gap-3 transition-shadow hover:shadow-lg">
                <Icon aria-hidden="true" className="mb-2 size-12 rounded-2xl bg-blush p-3 text-accent" />
                <h3 className="font-heading text-xl font-semibold">{t(`home.${key}Title`)}</h3>
                <p className="text-sm text-muted">{t(`home.${key}Body`)}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="pricing" className="grid gap-6">
        <div className="grid gap-1 text-center">
          <h2 id="pricing" className="font-heading text-3xl font-semibold sm:text-4xl">
            {t('home.pricingTitle')}
          </h2>
          <p className="text-sm text-muted">{t('home.pricingNote')}</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-3">
          {PLANS.map((plan) => (
            <li key={plan.id}>
              <Card className="grid h-full gap-3 py-8 text-center">
                <h3 className="font-heading text-xl font-semibold">{t(`plans.${plan.id}`)}</h3>
                <p className="text-3xl font-semibold text-accent">{formatMoney(plan.pricePkr)}</p>
                <p className="text-xs text-muted">{t('plans.perMonth')}</p>
                <p className="mt-2 border-t border-line pt-5 text-sm">{t('plans.messages', { count: plan.messages })}</p>
                <p className="mx-auto rounded-full bg-blush px-3 py-1 text-sm font-medium text-accent">{t('plans.firstMonthFree')}</p>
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

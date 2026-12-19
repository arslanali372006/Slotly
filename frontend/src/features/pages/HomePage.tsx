import { ArrowUpRight } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { APP_NAME } from '../../config/brand'
import { Button } from '../../components/ui/Button'
import { useTranslation } from 'react-i18next'

export default function HomePage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  return (
    <section className="mx-auto grid min-h-[50vh] max-w-3xl content-center gap-6 py-10 text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent">{APP_NAME}</p>
      <h1 className="font-heading text-4xl font-semibold leading-tight text-ink sm:text-6xl">
        {t('app.welcome')}
      </h1>
      <p className="mx-auto max-w-xl text-lg text-muted">{t('app.tagline')}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={() => void navigate('/signup')}>
          {t('auth.register')}
          <ArrowUpRight aria-hidden="true" className={i18n.dir() === 'rtl' ? 'size-4 rotate-[-90deg]' : 'size-4'} />
        </Button>
        <Link
          className="inline-flex min-h-11 items-center rounded-card border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-blush"
          to="/login"
        >
          {t('app.signIn')}
        </Link>
      </div>
    </section>
  )
}

import { Link, Outlet, useParams } from 'react-router-dom'
import { APP_NAME } from '../../config/brand'
import { useTranslation } from 'react-i18next'
import { LanguageSwitcher } from './LanguageSwitcher'

export function PublicLayout() {
  const { t } = useTranslation()
  const { slug } = useParams()
  const loginPath = slug ? `/s/${slug}/login` : '/login'

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link className="font-heading text-xl font-semibold text-ink" to="/">
            {APP_NAME}
          </Link>
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <Link
              className="inline-flex min-h-11 items-center rounded-card px-3 text-sm font-semibold text-accent hover:bg-blush"
              to={loginPath}
            >
              {t('app.signIn')}
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto min-h-[calc(100vh-9rem)] max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <Outlet />
      </main>
      <footer className="border-t border-line px-4 py-5 text-center text-sm text-muted">{t('app.tagline')}</footer>
    </div>
  )
}

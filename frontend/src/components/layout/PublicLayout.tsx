import { Link, Outlet, useNavigate, useParams } from 'react-router-dom'
import { APP_NAME } from '../../config/brand'
import { useTranslation } from 'react-i18next'
import { LanguageSwitcher } from './LanguageSwitcher'
import { usePublicSalon } from '../../features/customer/api'
import { useSessionStore } from '../../features/auth/session'

export function PublicLayout() {
  const { t } = useTranslation()
  const { slug } = useParams()
  const navigate = useNavigate()
  const salonQuery = usePublicSalon(slug)
  const user = useSessionStore((state) => state.user)
  const tenant = useSessionStore((state) => state.tenant)
  const logout = useSessionStore((state) => state.logout)
  const loginPath = slug ? `/s/${slug}/login` : '/login'
  const salonPath = slug ? `/s/${slug}` : '/'
  const canViewBookings = user?.role === 'customer' && tenant?.slug === slug
  const heading = slug ? salonQuery.data?.name ?? APP_NAME : APP_NAME

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex min-h-[76px] max-w-6xl items-center justify-between gap-2 sm:gap-4 px-4 sm:px-6">
          <Link className="flex min-w-0 flex-1 items-center gap-2 font-heading text-xl font-semibold sm:text-2xl text-ink" to={salonPath}>
            {!slug && <img src="/icon.svg" alt="" className="hidden size-9 rounded-xl min-[375px]:block" />}
            <span className="truncate">{heading}</span>
          </Link>
          <div className="flex min-w-0 shrink-0 items-center gap-0 sm:gap-3">
            <LanguageSwitcher />
            {canViewBookings ? (
              <Link
                className="inline-flex min-h-11 items-center rounded-card px-2 text-sm font-semibold text-accent hover:bg-blush sm:px-3"
                to={`/s/${slug}/bookings`}
              >
                {t('app.myBookings')}
              </Link>
            ) : null}
            {user ? (
              <button
                type="button"
                className="inline-flex min-h-11 items-center rounded-card px-2 text-sm font-semibold text-accent hover:bg-blush sm:px-3"
                onClick={() => {
                  logout()
                  void navigate(salonPath, { replace: true })
                }}
              >
                {t('app.signOut')}
              </button>
            ) : (
              <Link
                className="inline-flex min-h-11 items-center rounded-full bg-accent px-4 text-sm font-semibold text-white hover:bg-[#421b39] sm:px-6"
                to={loginPath}
              >
                {t('app.signIn')}
              </Link>
            )}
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

import {
  CalendarDays,
  ChartNoAxesCombined,
  CreditCard,
  Scissors,
  Settings,
  UsersRound,
} from 'lucide-react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { APP_NAME } from '../../config/brand'
import { useSessionStore } from '../../features/auth/session'
import { useTranslation } from 'react-i18next'
import { Button } from '../ui/Button'
import { LanguageSwitcher } from './LanguageSwitcher'
import { TenantBanner } from './TenantBanner'

const navigation = [
  { to: '/app', label: 'app.dashboard', icon: ChartNoAxesCombined, ownerOnly: false },
  { to: '/app/calendar', label: 'app.calendar', icon: CalendarDays, ownerOnly: false },
  { to: '/app/services', label: 'app.services', icon: Scissors, ownerOnly: true },
  { to: '/app/team', label: 'app.team', icon: UsersRound, ownerOnly: true },
  { to: '/app/billing', label: 'app.billing', icon: CreditCard, ownerOnly: true },
  { to: '/app/settings', label: 'app.settings', icon: Settings, ownerOnly: true },
] as const

export function AppLayout() {
  const { t } = useTranslation()
  const role = useSessionStore((state) => state.user?.role)
  const logout = useSessionStore((state) => state.logout)
  const tenantName = useSessionStore((state) => state.tenant?.name)
  const navigate = useNavigate()
  const links = navigation.filter((item) => !item.ownerOnly || role === 'owner')

  function signOut(): void {
    logout()
    void navigate('/login')
  }

  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex min-h-16 max-w-[90rem] items-center justify-between gap-3 px-4 sm:px-6">
          <Link className="min-w-0 truncate font-heading text-xl font-semibold text-ink" to="/app">
            {tenantName ?? APP_NAME}
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Button className="hidden sm:inline-flex" variant="ghost" onClick={signOut}>
              {t('app.signOut')}
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[90rem] lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="hidden min-h-[calc(100vh-4rem)] border-e border-line bg-surface p-4 lg:block">
          <nav aria-label={t('app.navigation')} className="grid gap-1">
            {links.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                end={to === '/app'}
                className={({ isActive }) =>
                  `flex min-h-11 items-center gap-3 rounded-card px-3 text-sm font-medium ${isActive ? 'bg-blush text-accent' : 'text-muted hover:bg-bg hover:text-ink'}`
                }
                to={to}
              >
                <Icon aria-hidden="true" className="size-4" />
                {t(label)}
              </NavLink>
            ))}
          </nav>
          <Button className="mt-6 w-full" variant="secondary" onClick={signOut}>
            {t('app.signOut')}
          </Button>
        </aside>
        <main className="min-w-0 px-4 pb-24 pt-6 sm:px-6 lg:pb-10 lg:pt-8">
          <TenantBanner />
          <Outlet />
        </main>
      </div>
      <nav
        aria-label={t('app.navigation')}
        className="fixed [inset-inline:0] [inset-block-end:0] z-40 border-t border-line bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto flex min-h-16 items-stretch justify-around">
          {links.map(({ to, label, icon: Icon }) => (
            <li key={to} className="min-w-0 flex-1">
              <NavLink
                end={to === '/app'}
                className={({ isActive }) =>
                  `flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-card px-0.5 text-[0.65rem] ${isActive ? 'text-accent' : 'text-muted'}`
                }
                to={to}
              >
                <Icon aria-hidden="true" className="size-5" />
                <span className="w-full truncate text-center">{t(label)}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

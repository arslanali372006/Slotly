import { Link, Outlet, useNavigate } from 'react-router-dom'
import { APP_NAME } from '../../config/brand'
import { useSessionStore } from '../../features/auth/session'
import { useTranslation } from 'react-i18next'
import { Button } from '../ui/Button'
import { LanguageSwitcher } from './LanguageSwitcher'

export function AdminLayout() {
  const { t } = useTranslation()
  const logout = useSessionStore((state) => state.logout)
  const navigate = useNavigate()

  function signOut(): void {
    logout()
    void navigate('/admin/login')
  }

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-ink text-accent-ink">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link className="font-heading text-xl font-semibold" to="/admin">
            {APP_NAME} · {t('app.admin')}
          </Link>
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <Button variant="ghost" className="text-accent-ink hover:text-ink" onClick={signOut}>
              {t('app.signOut')}
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <Outlet />
      </main>
    </div>
  )
}

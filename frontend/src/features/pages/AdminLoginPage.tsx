import { Link } from 'react-router-dom'
import { APP_NAME } from '../../config/brand'
import { LanguageSwitcher } from '../../components/layout/LanguageSwitcher'
import { StaffLoginForm } from '../auth/StaffLoginForm'

export default function AdminLoginPage() {
  return (
    <div className="min-h-screen bg-bg">
      <header className="flex min-h-16 items-center justify-between gap-3 px-4 sm:px-6">
        <Link className="font-heading text-xl font-semibold" to="/">
          {APP_NAME}
        </Link>
        <LanguageSwitcher />
      </header>
      <main className="px-4 py-10">
        <StaffLoginForm mode="admin" />
      </main>
    </div>
  )
}

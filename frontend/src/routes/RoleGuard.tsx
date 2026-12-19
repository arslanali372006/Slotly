import { Navigate, Outlet, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { getLoginDestination, useSessionStore } from '../features/auth/session'
import type { UserRole } from '../features/auth/session'
import { Skeleton } from '../components/ui/Skeleton'

interface RoleGuardProps {
  allowedRoles: readonly UserRole[]
  children?: ReactNode
}

export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const ready = useSessionStore((state) => state.ready)
  const user = useSessionStore((state) => state.user)
  const location = useLocation()

  if (!ready) {
    return (
      <main className="mx-auto grid min-h-64 max-w-3xl content-center gap-4 p-6" aria-busy="true">
        <Skeleton className="h-8 w-2/5" />
        <Skeleton className="h-28 w-full" />
      </main>
    )
  }

  if (!user) {
    return <Navigate to={getLoginDestination(location.pathname, location.search)} replace />
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/forbidden" replace />
  }

  return children ?? <Outlet />
}

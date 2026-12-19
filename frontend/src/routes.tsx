import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { AdminLayout } from './components/layout/AdminLayout'
import { AppLayout } from './components/layout/AppLayout'
import { PublicLayout } from './components/layout/PublicLayout'
import { Skeleton } from './components/ui/Skeleton'
import { RoleGuard } from './routes/RoleGuard'

const HomePage = lazy(() => import('./features/pages/HomePage'))
const SalonPage = lazy(() => import('./features/pages/SalonPage'))
const SalonLoginPage = lazy(() => import('./features/pages/SalonLoginPage'))
const SalonRegisterPage = lazy(() => import('./features/pages/SalonRegisterPage'))
const BookingPage = lazy(() => import('./features/pages/BookingPage'))
const MyBookingsPage = lazy(() => import('./features/pages/MyBookingsPage'))
const SignupPage = lazy(() => import('./features/pages/SignupPage'))
const LoginPage = lazy(() => import('./features/pages/LoginPage'))
const DashboardPage = lazy(() => import('./features/pages/DashboardPage'))
const CalendarPage = lazy(() => import('./features/pages/CalendarPage'))
const ServicesPage = lazy(() => import('./features/pages/ServicesPage'))
const TeamPage = lazy(() => import('./features/pages/TeamPage'))
const BillingPage = lazy(() => import('./features/pages/BillingPage'))
const SettingsPage = lazy(() => import('./features/pages/SettingsPage'))
const AdminLoginPage = lazy(() => import('./features/pages/AdminLoginPage'))
const AdminPage = lazy(() => import('./features/pages/AdminPage'))
const ForbiddenPage = lazy(() => import('./features/pages/ForbiddenPage'))
const NotFoundPage = lazy(() => import('./features/pages/NotFoundPage'))

function PageFallback() {
  return (
    <div className="mx-auto grid max-w-3xl gap-4 p-6" aria-busy="true">
      <Skeleton className="h-8 w-2/5" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}

function page(element: ReactNode) {
  return <Suspense fallback={<PageFallback />}>{element}</Suspense>
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      { index: true, element: page(<HomePage />) },
      { path: 'signup', element: page(<SignupPage />) },
      { path: 'login', element: page(<LoginPage />) },
      {
        path: 's/:slug',
        children: [
          { index: true, element: page(<SalonPage />) },
          { path: 'login', element: page(<SalonLoginPage />) },
          { path: 'register', element: page(<SalonRegisterPage />) },
          { path: 'book', element: page(<BookingPage />) },
          {
            element: <RoleGuard allowedRoles={['customer']} />,
            children: [{ path: 'bookings', element: page(<MyBookingsPage />) }],
          },
          { path: '*', element: page(<NotFoundPage />) },
        ],
      },
      { path: 'forbidden', element: page(<ForbiddenPage />) },
      { path: '*', element: page(<NotFoundPage />) },
    ],
  },
  { path: '/admin/login', element: page(<AdminLoginPage />) },
  {
    path: '/app',
    element: (
      <RoleGuard allowedRoles={['owner', 'staff']}>
        <AppLayout />
      </RoleGuard>
    ),
    children: [
      { index: true, element: page(<DashboardPage />) },
      { path: 'calendar', element: page(<CalendarPage />) },
      {
        element: <RoleGuard allowedRoles={['owner']} />,
        children: [
          { path: 'services', element: page(<ServicesPage />) },
          { path: 'team', element: page(<TeamPage />) },
          { path: 'billing', element: page(<BillingPage />) },
          { path: 'settings', element: page(<SettingsPage />) },
        ],
      },
      { path: '*', element: page(<NotFoundPage />) },
    ],
  },
  {
    path: '/admin',
    element: (
      <RoleGuard allowedRoles={['admin']}>
        <AdminLayout />
      </RoleGuard>
    ),
    children: [
      { index: true, element: page(<AdminPage />) },
      { path: '*', element: page(<NotFoundPage />) },
    ],
  },
], {
  future: {
    v7_relativeSplatPath: true,
  },
})

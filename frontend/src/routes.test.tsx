import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { useSessionStore } from './features/auth/session'
import { RoleGuard } from './routes/RoleGuard'

function CurrentLocation() {
  const location = useLocation()
  return <p>{`${location.pathname}${location.search}`}</p>
}

function renderGuard(initialPath: string, roles: readonly ('owner' | 'staff' | 'customer' | 'admin')[]) {
  return render(
    <MemoryRouter
      initialEntries={[initialPath]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route element={<RoleGuard allowedRoles={roles} />}>
          <Route path="/app/calendar" element={<p>Private calendar</p>} />
        </Route>
        <Route path="/forbidden" element={<p>Forbidden page</p>} />
        <Route path="*" element={<CurrentLocation />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('role guard', () => {
  beforeEach(() => {
    useSessionStore.setState({ token: null, user: null, tenant: null, ready: true, error: null })
  })

  it('redirects signed-out visitors to login with the current path', () => {
    renderGuard('/app/calendar?date=2026-03-10', ['owner', 'staff'])

    expect(screen.getByText('/login?next=%2Fapp%2Fcalendar%3Fdate%3D2026-03-10')).toBeInTheDocument()
    expect(screen.queryByText('Private calendar')).not.toBeInTheDocument()
  })

  it('prevents a customer from entering a salon route', () => {
    useSessionStore.setState({
      user: {
        user_id: '00000000-0000-4000-8000-000000000001',
        tenant_id: '00000000-0000-4000-8000-000000000002',
        role: 'customer',
        name: 'Test user',
        email: 'user@example.test',
      },
    })
    renderGuard('/app/calendar', ['owner', 'staff'])

    expect(screen.getByText('Forbidden page')).toBeInTheDocument()
    expect(screen.queryByText('Private calendar')).not.toBeInTheDocument()
  })

  it('renders the route for an allowed role', () => {
    useSessionStore.setState({
      user: {
        user_id: '00000000-0000-4000-8000-000000000001',
        tenant_id: '00000000-0000-4000-8000-000000000002',
        role: 'owner',
        name: 'Test user',
        email: 'user@example.test',
      },
    })
    renderGuard('/app/calendar', ['owner', 'staff'])

    expect(screen.getByText('Private calendar')).toBeInTheDocument()
  })
})

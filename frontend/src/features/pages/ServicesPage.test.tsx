import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../../test/server'
import { renderAt } from '../../test/render'
import { useSessionStore } from '../auth/session'
import ServicesPage from './ServicesPage'

beforeEach(() => {
  useSessionStore.setState({ token: 'tok', ready: true, error: null, user: null, tenant: null })
})

describe('services page', () => {
  it('lists services, marks a paused one, and pauses via PATCH', async () => {
    let patch: unknown
    server.use(
      http.get('*/v1/services', () =>
        HttpResponse.json([
          { id: 's1', name: 'Haircut', duration_min: 45, price_pkr: 2500, active: true },
          { id: 's2', name: 'Old colour', duration_min: 90, price_pkr: 6000, active: false },
        ]),
      ),
      http.patch('*/v1/services/s1', async ({ request }) => {
        patch = await request.json()
        return HttpResponse.json({ id: 's1', name: 'Haircut', duration_min: 45, price_pkr: 2500, active: false })
      }),
    )
    const user = userEvent.setup()
    renderAt('/app/services', '/app/services', <ServicesPage />)
    expect(await screen.findByRole('heading', { name: 'Haircut' })).toBeInTheDocument()
    expect(screen.getByText("Paused: customers can't book it")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Pause Haircut/ }))
    await waitFor(() => expect(patch).toEqual({ active: false }))
  })

  it('creates a service with numeric duration and price, and rejects bad numbers', async () => {
    let created: unknown
    server.use(
      http.get('*/v1/services', () => HttpResponse.json([])),
      http.post('*/v1/services', async ({ request }) => {
        created = await request.json()
        return HttpResponse.json({ id: 'n', name: 'Facial', duration_min: 30, price_pkr: 1800, active: true }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderAt('/app/services', '/app/services', <ServicesPage />)
    await user.click((await screen.findAllByRole('button', { name: 'Add service' }))[0]!)
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Service name'), 'Facial')
    await user.clear(within(dialog).getByLabelText('Duration (minutes)'))
    await user.type(within(dialog).getByLabelText('Duration (minutes)'), '0')
    await user.type(within(dialog).getByLabelText('Price (PKR)'), '1800')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Use a whole number from 1 to 600.')).toBeInTheDocument()
    await user.clear(within(dialog).getByLabelText('Duration (minutes)'))
    await user.type(within(dialog).getByLabelText('Duration (minutes)'), '30')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(created).toEqual({ name: 'Facial', duration_min: 30, price_pkr: 1800 }))
  })
})

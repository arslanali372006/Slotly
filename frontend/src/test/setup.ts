import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import i18n from '../i18n'
import { server } from './server'

vi.stubEnv('VITE_AUTH_URL', 'http://localhost:8001')
vi.stubEnv('VITE_BOOKING_URL', 'http://localhost:8002')
vi.stubEnv('VITE_BILLING_URL', 'http://localhost:8003')

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(async () => {
  cleanup()
  server.resetHandlers()
  await i18n.changeLanguage('en')
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterAll(() => server.close())

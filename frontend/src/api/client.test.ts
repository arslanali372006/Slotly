import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, configureApiClient, createApiClient } from './client'
import { server } from '../test/server'

describe('API client', () => {
  const onUnauthorized = vi.fn()
  const client = createApiClient<Record<string, unknown>>('booking')

  beforeEach(() => {
    configureApiClient({ getToken: () => 'test-token', onUnauthorized })
  })

  afterEach(() => {
    onUnauthorized.mockReset()
    configureApiClient({ getToken: () => null, onUnauthorized: () => undefined })
  })

  it('sends bearer auth, JSON, and omits credentials', async () => {
    let authorization: string | null = null
    let credentials: RequestCredentials | undefined
    let contentType: string | null = null
    server.use(
      http.post('*/client-test', async ({ request }) => {
        authorization = request.headers.get('Authorization')
        contentType = request.headers.get('Content-Type')
        credentials = request.credentials
        return HttpResponse.json({ accepted: true })
      }),
    )

    await expect(
      client.request<{ accepted: boolean }>('/client-test', {
        method: 'POST',
        body: { value: 'sample' },
      }),
    ).resolves.toEqual({ accepted: true })

    expect(authorization).toBe('Bearer test-token')
    expect(contentType).toContain('application/json')
    expect(credentials).toBe('omit')
  })

  it('maps validation errors to form fields', async () => {
    server.use(
      http.post('*/client-test', () =>
        HttpResponse.json(
          {
            detail: [{ loc: ['body', 'email'], msg: 'Enter a valid email.', type: 'value_error' }],
          },
          { status: 422 },
        ),
      ),
    )

    await expect(client.request('/client-test', { method: 'POST' })).rejects.toMatchObject({
      status: 422,
      message: 'Enter a valid email.',
      fieldErrors: { email: 'Enter a valid email.' },
    })
  })

  it('exposes Retry-After for rate limits', async () => {
    server.use(
      http.get('*/client-test', () =>
        HttpResponse.json({ detail: 'Too many requests.' }, { status: 429, headers: { 'Retry-After': '12' } }),
      ),
    )

    await expect(client.request('/client-test')).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 12,
    })
  })

  it('calls the global unauthorized handler for authenticated 401 responses', async () => {
    server.use(
      http.get('*/client-test', () =>
        HttpResponse.json({ detail: 'Unauthorized.' }, { status: 401 }),
      ),
    )

    await expect(client.request('/client-test')).rejects.toBeInstanceOf(ApiError)
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })

  it('normalizes network failures', async () => {
    server.use(http.get('*/client-test', () => HttpResponse.error()))

    await expect(client.request('/client-test')).rejects.toMatchObject({
      status: 0,
      message: 'Network request failed.',
    })
  })
})

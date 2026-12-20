import type { paths as AuthPaths } from './schema/auth'
import type { paths as BookingPaths } from './schema/booking'
import type { paths as BillingPaths } from './schema/billing'
import i18n from '../i18n'

export type ApiService = 'auth' | 'booking' | 'billing'
export type FieldErrors = Record<string, string>
export type TokenProvider = () => string | null
export type UnauthorizedHandler = () => void

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }

export interface ApiRequestOptions extends Omit<RequestInit, 'body' | 'credentials' | 'headers'> {
  auth?: boolean
  body?: JsonValue
  headers?: HeadersInit
  query?: Record<string, string | number | boolean | undefined>
}

export class ApiError extends Error {
  readonly status: number
  readonly fieldErrors: FieldErrors | undefined
  readonly retryAfterSeconds: number | undefined

  constructor(
    status: number,
    message: string,
    fieldErrors?: FieldErrors,
    retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
    this.retryAfterSeconds = retryAfterSeconds
  }
}

let tokenProvider: TokenProvider = () => null
let unauthorizedHandler: UnauthorizedHandler = () => undefined

export function configureApiClient(options: {
  getToken: TokenProvider
  onUnauthorized: UnauthorizedHandler
}): void {
  tokenProvider = options.getToken
  unauthorizedHandler = options.onUnauthorized
}

declare global {
  interface Window {
    /** Written by /config.js at container start, so one build works on any server. */
    __SLOTLY_CONFIG__?: Partial<Record<ApiService, string>>
  }
}

function getServiceUrl(service: ApiService): string {
  const runtimeUrl = typeof window === 'undefined' ? undefined : window.__SLOTLY_CONFIG__?.[service]
  const configuredUrl =
    runtimeUrl ||
    {
      auth: import.meta.env.VITE_AUTH_URL,
      booking: import.meta.env.VITE_BOOKING_URL,
      billing: import.meta.env.VITE_BILLING_URL,
    }[service]

  if (!configuredUrl) {
    throw new Error(`Missing VITE_${service.toUpperCase()}_URL configuration.`)
  }

  return configuredUrl.replace(/\/+$/, '')
}

function getFieldErrors(detail: unknown): FieldErrors | undefined {
  if (!Array.isArray(detail)) {
    return undefined
  }

  const errors: FieldErrors = {}
  for (const item of detail) {
    if (!isRecord(item) || !Array.isArray(item.loc) || typeof item.msg !== 'string') {
      continue
    }

    const path = item.loc
      .filter((segment): segment is string | number => typeof segment === 'string' || typeof segment === 'number')
      .filter((segment) => segment !== 'body' && segment !== 'query' && segment !== 'path')
      .join('.')
    if (path) {
      errors[path] = item.msg
    }
  }

  return Object.keys(errors).length > 0 ? errors : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) {
    return undefined
  }

  const seconds = Number(header)
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds)
  }

  const retryAt = Date.parse(header)
  return Number.isNaN(retryAt) ? undefined : Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
}

async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) {
    return undefined
  }

  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

function createApiError(response: Response, body: unknown): ApiError {
  const detail = isRecord(body) ? body.detail : undefined
  const validationMessage = Array.isArray(detail)
    ? detail.map((entry) => (isRecord(entry) && typeof entry.msg === 'string' ? entry.msg : '')).filter(Boolean).join('. ')
    : ''
  const message =
    typeof detail === 'string'
      ? detail
      : validationMessage || i18n.t('errors.request', { status: response.status })

  return new ApiError(
    response.status,
    message,
    getFieldErrors(detail),
    parseRetryAfter(response.headers.get('Retry-After')),
  )
}

type PathWithVariables<Path extends string> = Path extends `${infer Prefix}{${string}}${infer Suffix}`
  ? `${Prefix}${string}${PathWithVariables<Suffix>}`
  : Path

type ApiPath<TPaths extends object> = PathWithVariables<Extract<keyof TPaths, string>>

export interface ApiClient<TPaths extends object = Record<string, unknown>> {
  request<TResponse>(path: ApiPath<TPaths>, options?: ApiRequestOptions): Promise<TResponse>
}

export function createApiClient<TPaths extends object = Record<string, unknown>>(
  service: ApiService,
): ApiClient<TPaths> {
  return {
    async request<TResponse>(path: ApiPath<TPaths>, options: ApiRequestOptions = {}): Promise<TResponse> {
      const { auth = true, body, headers, query, ...requestOptions } = options
      const url = new URL(`${getServiceUrl(service)}${path}`, window.location.origin)
      for (const [key, value] of Object.entries(query ?? {})) {
        if (value !== undefined) {
          url.searchParams.set(key, String(value))
        }
      }

      const requestHeaders = new Headers(headers)
      if (body !== undefined) {
        requestHeaders.set('Content-Type', 'application/json')
      }

      const token = auth ? tokenProvider() : null
      if (token) {
        requestHeaders.set('Authorization', `Bearer ${token}`)
      }

      let response: Response
      try {
        const requestInit: RequestInit = {
          ...requestOptions,
          credentials: 'omit',
          headers: requestHeaders,
        }
        if (body !== undefined) {
          requestInit.body = JSON.stringify(body)
        }
        response = await fetch(url, requestInit)
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          throw error
        }
        if (error instanceof TypeError) {
          throw new ApiError(0, i18n.t('errors.network'))
        }
        throw error
      }

      const responseBody = await readResponseBody(response)
      if (!response.ok) {
        const apiError = createApiError(response, responseBody)
        if (response.status === 401 && token) {
          unauthorizedHandler()
        }
        throw apiError
      }

      return responseBody as TResponse
    },
  }
}

export const authClient = createApiClient<AuthPaths>('auth')
export const bookingClient = createApiClient<BookingPaths>('booking')
export const billingClient = createApiClient<BillingPaths>('billing')

export interface DownloadedFile {
  blob: Blob
  filename: string
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  const match = header?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)
  return match?.[1] ? decodeURIComponent(match[1]) : fallback
}

/** Authenticated file download (JSON/CSV exports). Throws ApiError like request(). */
export async function downloadFile(
  service: ApiService,
  path: string,
  fallbackName: string,
): Promise<DownloadedFile> {
  const headers = new Headers()
  const token = tokenProvider()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  let response: Response
  try {
    response = await fetch(`${getServiceUrl(service)}${path}`, { credentials: 'omit', headers })
  } catch {
    throw new ApiError(0, i18n.t('errors.network'))
  }
  if (!response.ok) {
    const apiError = createApiError(response, await readResponseBody(response))
    if (response.status === 401 && token) {
      unauthorizedHandler()
    }
    throw apiError
  }
  return {
    blob: await response.blob(),
    filename: filenameFromDisposition(response.headers.get('Content-Disposition'), fallbackName),
  }
}

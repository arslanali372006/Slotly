import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, authClient } from '../../api/client'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { useRateLimitSeconds } from '../../lib/useRateLimit'
import { useSessionStore } from './session'

const LAST_SALON_KEY = 'slotly_last_salon'

interface Fields {
  slug: string
  email: string
  password: string
}

function readLastSalon(): string {
  try {
    return window.localStorage.getItem(LAST_SALON_KEY) ?? ''
  } catch {
    return ''
  }
}

function safeNext(next: string | null, prefix: string): string | null {
  return next && next.startsWith(prefix) && !next.startsWith('//') ? next : null
}

interface StaffLoginFormProps {
  /** 'salon' = owner / front desk (needs a salon address); 'admin' = platform operator. */
  mode: 'salon' | 'admin'
}

export function StaffLoginForm({ mode }: StaffLoginFormProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const acceptToken = useSessionStore((state) => state.acceptToken)
  const logout = useSessionStore((state) => state.logout)
  const [requestError, setRequestError] = useState<unknown>(null)
  const retrySeconds = useRateLimitSeconds(requestError)
  const isAdmin = mode === 'admin'
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({
    defaultValues: { slug: params.get('salon') ?? readLastSalon(), email: '', password: '' },
  })

  const submit = handleSubmit(async (values) => {
    setRequestError(null)
    try {
      const slug = values.slug.trim().toLowerCase()
      const response = await authClient.request<{ access_token: string }>('/v1/auth/login', {
        auth: false,
        method: 'POST',
        body: {
          email: values.email.trim(),
          password: values.password,
          ...(isAdmin ? {} : { tenant_slug: slug }),
        },
      })
      await acceptToken(response.access_token)
      const role = useSessionStore.getState().user?.role
      const allowed = isAdmin ? role === 'admin' : role === 'owner' || role === 'staff'
      if (!allowed) {
        logout()
        throw new Error(isAdmin ? t('auth.adminWrongRole') : t('auth.wrongRole'))
      }
      if (!isAdmin) {
        try {
          window.localStorage.setItem(LAST_SALON_KEY, slug)
        } catch {
          /* private mode: remembering the salon is a convenience only */
        }
      }
      const next = safeNext(params.get('next'), isAdmin ? '/admin' : '/app')
      void navigate(next ?? (isAdmin ? '/admin' : '/app'), { replace: true })
    } catch (error) {
      setRequestError(error)
    }
  })

  const message =
    requestError instanceof ApiError && requestError.status === 429
      ? retrySeconds > 0
        ? t('customer.rateLimitWait', { seconds: retrySeconds })
        : t('customer.rateLimited')
      : requestError instanceof Error
        ? requestError.message
        : null

  return (
    <Card className="mx-auto grid w-full max-w-md gap-5 p-6 sm:p-8">
      <header className="grid gap-2">
        <h1 className="font-heading text-3xl font-semibold">
          {isAdmin ? t('auth.adminTitle') : t('auth.staffLoginTitle')}
        </h1>
        <p className="text-sm text-muted">
          {isAdmin ? t('auth.adminDescription') : t('auth.staffLoginDescription')}
        </p>
      </header>
      {message ? (
        <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
          {message}
        </p>
      ) : null}
      <form className="grid gap-4" noValidate onSubmit={(event) => void submit(event)}>
        <fieldset className="grid gap-4" disabled={isSubmitting || retrySeconds > 0}>
          {isAdmin ? null : (
            <FormField
              id="slug"
              label={t('auth.salonAddress')}
              hint={t('auth.salonAddressHint')}
              error={errors.slug?.message}
            >
              <Input
                id="slug"
                autoCapitalize="none"
                autoComplete="organization"
                aria-invalid={Boolean(errors.slug)}
                {...register('slug', { required: t('auth.validation.slug') })}
              />
            </FormField>
          )}
          <FormField id="email" label={t('auth.email')} error={errors.email?.message}>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              aria-invalid={Boolean(errors.email)}
              {...register('email', {
                required: t('auth.validation.email'),
                pattern: { value: /^\S+@\S+\.\S+$/, message: t('auth.validation.email') },
              })}
            />
          </FormField>
          <FormField id="password" label={t('auth.password')} error={errors.password?.message}>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              aria-invalid={Boolean(errors.password)}
              {...register('password', { required: t('auth.validation.password') })}
            />
          </FormField>
          <Button type="submit" loading={isSubmitting}>
            {t('auth.login')}
          </Button>
        </fieldset>
      </form>
      {isAdmin ? null : (
        <p className="text-center text-sm text-muted">
          {t('auth.newHere')}{' '}
          <Link className="font-semibold text-accent underline" to="/signup">
            {t('auth.createSalon')}
          </Link>
        </p>
      )}
    </Card>
  )
}

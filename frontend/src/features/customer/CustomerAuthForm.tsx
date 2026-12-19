import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { CheckCircle2, Circle } from 'lucide-react'
import { ApiError, authClient } from '../../api/client'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { Skeleton } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { useSessionStore } from '../auth/session'
import { usePublicSalon } from './api'
import { useRateLimitSeconds } from '../../lib/useRateLimit'

const emailSchema = z.string().email()
const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
})
const registrationSchema = z.object({
  name: z.string().min(1).max(80),
  email: emailSchema,
  phone: z.string().min(7).max(32),
  password: z.string().min(8).max(128),
})

type LoginFields = z.infer<typeof loginSchema>
type RegistrationFields = z.infer<typeof registrationSchema>
type AuthMode = 'login' | 'register'

function getReturnPath(next: string | null, slug: string): string {
  const defaultPath = `/s/${slug}/book`
  if (!next || !next.startsWith(`/s/${slug}/`) || next.startsWith('//')) {
    return defaultPath
  }
  return next
}

function isFieldError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

function CustomerLoginForm({ slug, nextPath }: { slug: string; nextPath: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const acceptToken = useSessionStore((state) => state.acceptToken)
  const logout = useSessionStore((state) => state.logout)
  const [requestError, setRequestError] = useState<unknown>(null)
  const retrySeconds = useRateLimitSeconds(requestError)
  const form = useForm<LoginFields>({ mode: 'onBlur' })
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = form

  const submit = handleSubmit(async (values) => {
    setRequestError(null)
    clearErrors()
    const parsed = loginSchema.safeParse(values)
    if (!parsed.success) {
      return
    }
    try {
      const response = await authClient.request<{ access_token: string }>('/v1/auth/login', {
        auth: false,
        method: 'POST',
        body: { ...parsed.data, tenant_slug: slug },
      })
      await acceptToken(response.access_token)
      const session = useSessionStore.getState()
      if (session.user?.role !== 'customer' || session.tenant?.slug !== slug) {
        logout()
        throw new Error(t('customer.wrongSalon'))
      }
      toast({ title: t('customer.loginSuccess'), variant: 'success' })
      navigate(nextPath, { replace: true })
    } catch (error) {
      if (isFieldError(error) && error.fieldErrors) {
        for (const [field, message] of Object.entries(error.fieldErrors)) {
          if (field === 'email' || field === 'password') {
            setError(field, { type: 'server', message })
          }
        }
      }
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
    <form className="grid gap-5" noValidate onSubmit={(event) => void submit(event)}>
      {message ? (
        <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm text-ink" role="alert">
          {message}
        </p>
      ) : null}
      <fieldset className="grid gap-4" disabled={isSubmitting || retrySeconds > 0}>
        <FormField id="email" label={t('customer.email')} error={errors.email?.message}>
          <Input
            id="email"
            autoComplete="email"
            autoCapitalize="none"
            type="email"
            aria-invalid={Boolean(errors.email)}
            {...register('email', {
              validate: (value) => emailSchema.safeParse(value).success || t('customer.validation.email'),
            })}
          />
        </FormField>
        <FormField id="password" label={t('customer.password')} error={errors.password?.message}>
          <Input
            id="password"
            autoComplete="current-password"
            type="password"
            aria-invalid={Boolean(errors.password)}
            {...register('password', {
              validate: (value) =>
                loginSchema.shape.password.safeParse(value).success || t('customer.validation.passwordRequired'),
            })}
          />
        </FormField>
        <Button type="submit" loading={isSubmitting} disabled={retrySeconds > 0}>
          {t('auth.login')}
        </Button>
      </fieldset>
      <p className="text-center text-sm text-muted">
        {t('customer.noAccount')}{' '}
        <Link className="font-semibold text-accent underline-offset-4 hover:underline" to={`/s/${slug}/register?next=${encodeURIComponent(nextPath)}`}>
          {t('auth.register')}
        </Link>
      </p>
    </form>
  )
}

function CustomerRegistrationForm({ slug, nextPath }: { slug: string; nextPath: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const acceptToken = useSessionStore((state) => state.acceptToken)
  const logout = useSessionStore((state) => state.logout)
  const [requestError, setRequestError] = useState<unknown>(null)
  const retrySeconds = useRateLimitSeconds(requestError)
  const form = useForm<RegistrationFields>({ mode: 'onBlur' })
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    watch,
    formState: { errors, isSubmitting },
  } = form
  const password = watch('password') ?? ''

  const submit = handleSubmit(async (values) => {
    setRequestError(null)
    clearErrors()
    const parsed = registrationSchema.safeParse(values)
    if (!parsed.success) {
      return
    }
    try {
      const response = await authClient.request<{ access_token: string }>('/v1/auth/register-customer', {
        auth: false,
        method: 'POST',
        body: { ...parsed.data, tenant_slug: slug },
      })
      await acceptToken(response.access_token)
      const session = useSessionStore.getState()
      if (session.user?.role !== 'customer' || session.tenant?.slug !== slug) {
        logout()
        throw new Error(t('customer.wrongSalon'))
      }
      toast({ title: t('customer.registerSuccess'), variant: 'success' })
      navigate(nextPath, { replace: true })
    } catch (error) {
      if (isFieldError(error) && error.fieldErrors) {
        for (const [field, message] of Object.entries(error.fieldErrors)) {
          if (field === 'name' || field === 'email' || field === 'phone' || field === 'password') {
            setError(field, { type: 'server', message })
          }
        }
      }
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
    <form className="grid gap-5" noValidate onSubmit={(event) => void submit(event)}>
      {message ? (
        <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm text-ink" role="alert">
          {message}
        </p>
      ) : null}
      <fieldset className="grid gap-4" disabled={isSubmitting || retrySeconds > 0}>
        <FormField id="name" label={t('customer.name')} error={errors.name?.message}>
          <Input
            id="name"
            autoComplete="name"
            maxLength={80}
            aria-invalid={Boolean(errors.name)}
            {...register('name', {
              validate: (value) =>
                registrationSchema.shape.name.safeParse(value).success || t('customer.validation.name'),
            })}
          />
        </FormField>
        <FormField id="email" label={t('customer.email')} error={errors.email?.message}>
          <Input
            id="email"
            autoComplete="email"
            autoCapitalize="none"
            type="email"
            aria-invalid={Boolean(errors.email)}
            {...register('email', {
              validate: (value) => emailSchema.safeParse(value).success || t('customer.validation.email'),
            })}
          />
        </FormField>
        <FormField id="phone" label={t('customer.phone')} hint={t('customer.phoneHint')} error={errors.phone?.message}>
          <Input
            id="phone"
            autoComplete="tel"
            inputMode="tel"
            minLength={7}
            maxLength={32}
            aria-invalid={Boolean(errors.phone)}
            {...register('phone', {
              validate: (value) =>
                registrationSchema.shape.phone.safeParse(value).success || t('customer.validation.phone'),
            })}
          />
        </FormField>
        <FormField
          id="password"
          label={t('customer.password')}
          hint={t('customer.passwordHint')}
          error={errors.password?.message}
        >
          <Input
            id="password"
            autoComplete="new-password"
            type="password"
            minLength={8}
            maxLength={128}
            aria-invalid={Boolean(errors.password)}
            {...register('password', {
              validate: (value) =>
                registrationSchema.shape.password.safeParse(value).success || t('customer.validation.password'),
            })}
          />
          <ul className="grid gap-1 text-xs text-muted" aria-live="polite">
            <li className="flex items-center gap-2">
              {password.length >= 8 ? (
                <CheckCircle2 aria-hidden="true" className="size-4 text-ok" />
              ) : (
                <Circle aria-hidden="true" className="size-4" />
              )}
              {t('customer.passwordRuleMin')}
            </li>
            <li className="flex items-center gap-2">
              {password.length <= 128 ? (
                <CheckCircle2 aria-hidden="true" className="size-4 text-ok" />
              ) : (
                <Circle aria-hidden="true" className="size-4" />
              )}
              {t('customer.passwordRuleMax')}
            </li>
          </ul>
        </FormField>
        <Button type="submit" loading={isSubmitting} disabled={retrySeconds > 0}>
          {t('auth.register')}
        </Button>
      </fieldset>
      <p className="text-center text-sm text-muted">
        {t('customer.haveAccount')}{' '}
        <Link className="font-semibold text-accent underline-offset-4 hover:underline" to={`/s/${slug}/login?next=${encodeURIComponent(nextPath)}`}>
          {t('auth.login')}
        </Link>
      </p>
    </form>
  )
}

export function CustomerAuthForm({ mode }: { mode: AuthMode }) {
  const { t } = useTranslation()
  const { slug } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const salonQuery = usePublicSalon(slug)
  const user = useSessionStore((state) => state.user)
  const tenant = useSessionStore((state) => state.tenant)

  if (!slug) {
    return null
  }
  if (salonQuery.isPending) {
    return (
      <div className="mx-auto grid max-w-xl gap-4" aria-busy="true">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-80 w-full" />
      </div>
    )
  }
  if (salonQuery.isError) {
    return salonQuery.error instanceof ApiError && salonQuery.error.status === 404 ? (
      <Card className="mx-auto grid max-w-xl gap-3">
        <h1 className="font-heading text-3xl font-semibold">{t('customer.salonNotFound')}</h1>
        <p className="text-muted">{t('customer.salonNotFoundDescription')}</p>
      </Card>
    ) : (
      <ApiErrorState error={salonQuery.error} onRetry={() => void salonQuery.refetch()} />
    )
  }

  const nextPath = getReturnPath(searchParams.get('next'), slug)
  if (user?.role === 'customer' && tenant?.slug === slug) {
    return <Navigate to={nextPath} replace />
  }

  if (user) {
    return (
      <Card className="mx-auto grid max-w-xl gap-4">
        <h1 className="font-heading text-3xl font-semibold">{salonQuery.data.name}</h1>
        <p className="text-muted">{t('customer.wrongSalon')}</p>
        <Button
          onClick={() => {
            useSessionStore.getState().logout()
            void navigate(`/s/${slug}/login`, { replace: true })
          }}
        >
          {t('app.signOut')}
        </Button>
      </Card>
    )
  }

  return (
    <section className="mx-auto grid max-w-xl gap-5">
      <div className="grid gap-2 text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.12em] text-accent">{salonQuery.data.name}</p>
        <h1 className="font-heading text-3xl font-semibold sm:text-4xl">
          {mode === 'login' ? t('customer.loginTitle') : t('customer.registerTitle')}
        </h1>
        <p className="text-muted">
          {mode === 'login' ? t('customer.loginDescription') : t('customer.registerDescription')}
        </p>
      </div>
      <Card className="p-5 sm:p-7">
        {mode === 'login' ? (
          <CustomerLoginForm key={slug} slug={slug} nextPath={nextPath} />
        ) : (
          <CustomerRegistrationForm key={slug} slug={slug} nextPath={nextPath} />
        )}
      </Card>
    </section>
  )
}

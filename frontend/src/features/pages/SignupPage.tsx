import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { Check } from 'lucide-react'
import { ApiError, authClient } from '../../api/client'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { useToast } from '../../components/ui/Toast'
import { PLANS } from '../../config/plans'
import type { PlanId } from '../../config/plans'
import { formatMoney } from '../../lib/format'
import { useRateLimitSeconds } from '../../lib/useRateLimit'
import { useSessionStore } from '../auth/session'

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{2,39}$/
const EMAIL_PATTERN = /^\S+@\S+\.\S+$/

interface Fields {
  salon_name: string
  slug: string
  plan: PlanId
  owner_name: string
  email: string
  phone: string
  password: string
}

export function slugFromName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
}

const stepFields: Array<Array<keyof Fields>> = [
  ['salon_name', 'slug'],
  ['plan'],
  ['owner_name', 'email', 'phone', 'password'],
]

export default function SignupPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const acceptToken = useSessionStore((state) => state.acceptToken)
  const [step, setStep] = useState(0)
  const [slugTouched, setSlugTouched] = useState(false)
  const [requestError, setRequestError] = useState<unknown>(null)
  const retrySeconds = useRateLimitSeconds(requestError)
  const {
    register,
    handleSubmit,
    trigger,
    setValue,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({
    mode: 'onTouched',
    defaultValues: { salon_name: '', slug: '', plan: 'basic', owner_name: '', email: '', phone: '', password: '' },
  })
  const slug = watch('slug')
  const plan = watch('plan')
  const nameField = register('salon_name', {
    validate: (value) => (value.trim().length >= 2 && value.trim().length <= 80) || t('signup.salonNameError'),
  })

  async function goNext(): Promise<void> {
    if (await trigger(stepFields[step])) {
      setStep((current) => current + 1)
    }
  }

  const submit = handleSubmit(async (values) => {
    setRequestError(null)
    try {
      const response = await authClient.request<{ access_token: string }>('/v1/auth/register-tenant', {
        auth: false,
        method: 'POST',
        body: {
          salon_name: values.salon_name.trim(),
          ...(values.slug ? { slug: values.slug } : {}),
          plan: values.plan,
          owner_name: values.owner_name.trim(),
          email: values.email.trim(),
          password: values.password,
          ...(values.phone.trim() ? { phone: values.phone.trim() } : {}),
        },
      })
      await acceptToken(response.access_token)
      toast({ title: t('signup.created'), variant: 'success' })
      void navigate('/app', { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setError('slug', { type: 'server', message: t('signup.slugTaken') })
        setStep(0)
        return
      }
      if (error instanceof ApiError && error.fieldErrors) {
        for (const [field, message] of Object.entries(error.fieldErrors)) {
          if (field in values) {
            setError(field as keyof Fields, { type: 'server', message })
          }
        }
      }
      setRequestError(error)
    }
  })

  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const banner =
    requestError instanceof ApiError && requestError.status === 429
      ? retrySeconds > 0
        ? t('customer.rateLimitWait', { seconds: retrySeconds })
        : t('customer.rateLimited')
      : requestError instanceof Error
        ? requestError.message
        : null
  const stepNames = [t('signup.stepSalon'), t('signup.stepPlan'), t('signup.stepOwner')]

  return (
    <Card className="mx-auto grid w-full max-w-xl gap-6 p-6 sm:p-8">
      <header className="grid gap-2">
        <h1 className="font-heading text-3xl font-semibold">{t('signup.title')}</h1>
        <p className="text-sm text-muted">{t('signup.description')}</p>
        <p className="text-sm font-medium text-accent" aria-live="polite">
          {t('signup.stepOf', { current: step + 1, total: 3 })} · {stepNames[step]}
        </p>
        <ol className="flex gap-2" aria-label={t('signup.steps')}>
          {stepNames.map((name, index) => (
            <li
              key={name}
              aria-current={index === step ? 'step' : undefined}
              className={`h-1.5 flex-1 rounded-chip ${index <= step ? 'bg-accent' : 'bg-line'}`}
            >
              <span className="sr-only">{name}</span>
            </li>
          ))}
        </ol>
      </header>

      {banner ? (
        <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
          {banner}
        </p>
      ) : null}

      <form className="grid gap-5" noValidate onSubmit={(event) => void submit(event)}>
        <fieldset className="grid gap-5" disabled={isSubmitting || retrySeconds > 0}>
          <div className={step === 0 ? 'grid gap-5' : 'hidden'}>
            <FormField id="salon_name" label={t('signup.salonName')} error={errors.salon_name?.message}>
              <Input
                id="salon_name"
                autoComplete="organization"
                aria-invalid={Boolean(errors.salon_name)}
                {...nameField}
                onChange={(event) => {
                  void nameField.onChange(event)
                  if (!slugTouched) {
                    setValue('slug', slugFromName(event.target.value), { shouldValidate: false })
                  }
                }}
              />
            </FormField>
            <FormField
              id="slug"
              label={t('signup.slug')}
              hint={t('signup.slugHint')}
              error={errors.slug?.message}
            >
              <Input
                id="slug"
                autoCapitalize="none"
                aria-invalid={Boolean(errors.slug)}
                {...register('slug', {
                  validate: (value) => SLUG_PATTERN.test(value) || t('signup.slugError'),
                  onChange: () => setSlugTouched(true),
                })}
              />
            </FormField>
            <p className="break-all rounded-card bg-blush px-3 py-2 text-sm" dir="ltr">
              <span className="text-muted">{t('signup.linkPreview')} </span>
              <strong>
                {origin}/s/{slug || '…'}
              </strong>
            </p>
          </div>

          <fieldset className={step === 1 ? 'grid gap-3' : 'hidden'}>
            <legend className="mb-1 font-semibold">{t('signup.choosePlan')}</legend>
            {PLANS.map((item) => (
              <label key={item.id} className="relative block cursor-pointer">
                <input
                  type="radio"
                  value={item.id}
                  className="peer sr-only"
                  {...register('plan')}
                />
                <span className="flex items-start justify-between gap-3 rounded-card border border-line bg-surface p-4 peer-checked:border-accent peer-checked:bg-blush peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                  <span className="grid gap-1">
                    <span className="font-heading text-lg font-semibold">{t(`plans.${item.id}`)}</span>
                    <span className="text-sm text-muted">{t('plans.messages', { count: item.messages })}</span>
                  </span>
                  <span className="grid justify-items-end gap-1 text-end">
                    <span className="font-semibold">{formatMoney(item.pricePkr)}</span>
                    <span className="text-xs text-muted">{t('plans.perMonth')}</span>
                    {plan === item.id ? <Check aria-hidden="true" className="size-4 text-accent" /> : null}
                  </span>
                </span>
              </label>
            ))}
            <p className="text-sm text-muted">
              <strong className="text-ink">{t('plans.firstMonthFree')}.</strong> {t('signup.planNote')}
            </p>
          </fieldset>

          <div className={step === 2 ? 'grid gap-4' : 'hidden'}>
            <FormField id="owner_name" label={t('signup.ownerName')} error={errors.owner_name?.message}>
              <Input
                id="owner_name"
                autoComplete="name"
                aria-invalid={Boolean(errors.owner_name)}
                {...register('owner_name', {
                  validate: (value) =>
                    (value.trim().length >= 1 && value.trim().length <= 80) || t('signup.ownerNameError'),
                })}
              />
            </FormField>
            <FormField id="email" label={t('auth.email')} error={errors.email?.message}>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                aria-invalid={Boolean(errors.email)}
                {...register('email', {
                  validate: (value) => EMAIL_PATTERN.test(value.trim()) || t('auth.validation.email'),
                })}
              />
            </FormField>
            <FormField id="phone" label={t('signup.phone')} error={errors.phone?.message}>
              <Input
                id="phone"
                type="tel"
                autoComplete="tel"
                aria-invalid={Boolean(errors.phone)}
                {...register('phone', { maxLength: { value: 32, message: t('signup.phoneError') } })}
              />
            </FormField>
            <FormField
              id="password"
              label={t('auth.password')}
              hint={t('signup.passwordHint')}
              error={errors.password?.message}
            >
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.password)}
                {...register('password', {
                  validate: (value) => (value.length >= 8 && value.length <= 128) || t('signup.passwordError'),
                })}
              />
            </FormField>
          </div>

          <div className="flex flex-wrap justify-between gap-3">
            {step > 0 ? (
              <Button type="button" variant="secondary" onClick={() => setStep(step - 1)}>
                {t('signup.back')}
              </Button>
            ) : (
              <span />
            )}
            {step < 2 ? (
              <Button type="button" onClick={() => void goNext()}>
                {t('signup.next')}
              </Button>
            ) : (
              <Button type="submit" loading={isSubmitting} disabled={retrySeconds > 0}>
                {t('signup.submit')}
              </Button>
            )}
          </div>
        </fieldset>
      </form>

      <p className="text-center text-sm text-muted">
        {t('signup.haveSalon')}{' '}
        <Link className="font-semibold text-accent underline" to="/login">
          {t('auth.login')}
        </Link>
      </p>
    </Card>
  )
}

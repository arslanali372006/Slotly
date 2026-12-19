import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { useRateLimitSeconds } from '../../lib/useRateLimit'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

interface ApiErrorStateProps {
  error: unknown
  onRetry: () => void
  title?: string
}

export function ApiErrorState({ error, onRetry, title }: ApiErrorStateProps) {
  const { t } = useTranslation()
  const remaining = useRateLimitSeconds(error)
  const rateLimited = error instanceof ApiError && error.status === 429
  const message = rateLimited
    ? remaining > 0
      ? t('customer.rateLimitWait', { seconds: remaining })
      : t('customer.rateLimited')
    : error instanceof Error
      ? error.message
      : t('errors.unexpected')

  return (
    <Card className="grid justify-items-start gap-3 border-bad/40" role="alert">
      <h2 className="font-heading text-xl font-semibold">{title ?? t('common.errorTitle')}</h2>
      <p className="text-sm text-muted">{message}</p>
      <Button variant="secondary" disabled={rateLimited && remaining > 0} onClick={onRetry}>
        {t('common.retry')}
      </Button>
    </Card>
  )
}

import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import { Card } from './Card'

interface ErrorStateProps {
  title?: string
  message: string
  onRetry: () => void
  retryLabel?: string
}

export function ErrorState({ title, message, onRetry, retryLabel }: ErrorStateProps) {
  const { t } = useTranslation()
  return (
    <Card className="grid justify-items-start gap-3 border-bad/40">
      <h2 className="font-heading text-xl font-semibold">{title ?? t('common.errorTitle')}</h2>
      <p className="text-sm text-muted">{message}</p>
      <Button variant="secondary" onClick={onRetry}>
        {retryLabel ?? t('common.retry')}
      </Button>
    </Card>
  )
}

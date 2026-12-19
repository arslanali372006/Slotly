import { LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export function Spinner({ label }: { label?: string }) {
  const { t } = useTranslation()
  return (
    <span role="status" aria-label={label ?? t('common.loading')} className="inline-flex items-center">
      <LoaderCircle aria-hidden="true" className="size-5 animate-spin text-accent" />
    </span>
  )
}

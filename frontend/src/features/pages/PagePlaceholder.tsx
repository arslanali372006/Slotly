import { useTranslation } from 'react-i18next'
import { Card } from '../../components/ui/Card'

interface PagePlaceholderProps {
  titleKey: string
  descriptionKey?: string
}

export function PagePlaceholder({ titleKey, descriptionKey = 'app.pageStub' }: PagePlaceholderProps) {
  const { t } = useTranslation()

  return (
    <Card className="mx-auto grid max-w-3xl gap-3 p-6 sm:p-8">
      <h1 className="font-heading text-3xl font-semibold text-ink">{t(titleKey)}</h1>
      <p className="text-muted">{t(descriptionKey)}</p>
    </Card>
  )
}

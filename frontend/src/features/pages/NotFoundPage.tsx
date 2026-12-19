import { useTranslation } from 'react-i18next'
import { Card } from '../../components/ui/Card'

export default function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <Card className="mx-auto grid max-w-2xl gap-3">
      <h1 className="font-heading text-3xl font-semibold">{t('app.notFoundTitle')}</h1>
      <p className="text-muted">{t('app.notFoundDescription')}</p>
    </Card>
  )
}

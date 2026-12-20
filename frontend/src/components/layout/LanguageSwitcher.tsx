import { useTranslation } from 'react-i18next'
import type { AppLanguage } from '../../i18n'

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation()
  const language: AppLanguage = i18n.language.startsWith('ur') ? 'ur' : 'en'

  return (
    <label className="inline-flex min-h-11 items-center gap-2 text-sm text-muted">
      <span className="sr-only sm:not-sr-only">{t('language.label')}</span>
      <select
        aria-label={t('language.label')}
        className="min-h-11 max-w-[7.5rem] rounded-card border border-line bg-surface px-2 text-ink"
        value={language}
        onChange={(event) => {
          void i18n.changeLanguage(event.currentTarget.value as AppLanguage)
        }}
      >
        <option value="en">{t('language.english')}</option>
        <option value="ur">{t('language.urdu')}</option>
      </select>
    </label>
  )
}

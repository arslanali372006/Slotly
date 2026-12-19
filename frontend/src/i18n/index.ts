import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './en.json'
import ur from './ur.json'

export type AppLanguage = 'en' | 'ur'

function getSavedLanguage(): AppLanguage {
  if (typeof window === 'undefined') {
    return 'en'
  }
  return window.localStorage.getItem('language') === 'ur' ? 'ur' : 'en'
}

function syncDocumentLanguage(language: string): void {
  if (typeof document === 'undefined') {
    return
  }

  const activeLanguage: AppLanguage = language.startsWith('ur') ? 'ur' : 'en'
  document.documentElement.lang = activeLanguage
  document.documentElement.dir = activeLanguage === 'ur' ? 'rtl' : 'ltr'
  window.localStorage.setItem('language', activeLanguage)
}

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      ur: { translation: ur },
    },
    lng: getSavedLanguage(),
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
  })

  i18n.on('languageChanged', syncDocumentLanguage)
}

syncDocumentLanguage(i18n.language)

export default i18n

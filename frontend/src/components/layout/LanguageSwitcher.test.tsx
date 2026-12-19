import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '../../i18n'
import { LanguageSwitcher } from './LanguageSwitcher'

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('language switcher', () => {
  it('persists Urdu and updates the document direction', async () => {
    render(<LanguageSwitcher />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), {
      target: { value: 'ur' },
    })

    await waitFor(() => {
      expect(document.documentElement.lang).toBe('ur')
      expect(document.documentElement.dir).toBe('rtl')
      expect(window.localStorage.getItem('language')).toBe('ur')
    })
  })
})

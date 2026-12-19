import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import { SlotGrid } from './SlotGrid'

const slots = [
  { startAt: '2030-03-10T09:00:00+05:00', staffIds: ['staff-a'] },
  { startAt: '2030-03-10T10:00:00+05:00', staffIds: ['staff-a'] },
  { startAt: '2030-03-10T11:00:00+05:00', staffIds: ['staff-b'] },
]

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('slot grid', () => {
  it('supports RTL arrow navigation and renders an accessible selected slot', async () => {
    await i18n.changeLanguage('ur')
    const onSelect = vi.fn()
    const { container } = render(
      <SlotGrid slots={slots} selectedStartAt={slots[0]!.startAt} onSelect={onSelect} />,
    )
    const buttons = screen.getAllByRole('button')

    expect(document.documentElement.dir).toBe('rtl')
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true')

    buttons[0]!.focus()
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowRight' })

    expect(buttons[2]).toHaveFocus()
    fireEvent.click(buttons[2]!)
    expect(onSelect).toHaveBeenCalledWith(slots[2])
    expect(container.firstChild).toMatchSnapshot()
  })
})

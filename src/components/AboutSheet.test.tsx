import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { DEFAULT_PREFERENCES } from '../core/preferences'
import { readPreferences } from '../storage/preferencesStore'
import { AboutSheet } from './AboutSheet'
import { copyFor, UI } from './strings'

describe('AboutSheet', () => {
  it('lists privacy, support, and source links', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<AboutSheet onClose={onClose} />)
    expect(screen.getByRole('heading', { name: UI.settings })).toBeTruthy()
    const about = screen.getByRole('group', { name: UI.about })
    expect(about.hasAttribute('open')).toBe(false)
    await user.click(screen.getByText(UI.about))
    expect(about.hasAttribute('open')).toBe(true)
    expect(screen.getByText(UI.aboutTitle)).toBeTruthy()
    expect(screen.getByText(UI.aboutTagline)).toBeTruthy()
    expect(screen.getByRole('link', { name: UI.aboutPrivacyLink })).toHaveProperty(
      'href',
      'https://anystring.app/privacy.html',
    )
    expect(screen.getByRole('link', { name: UI.aboutSupportLink })).toBeTruthy()
    expect(screen.getByRole('link', { name: UI.aboutSourceLink })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: UI.close }))
    expect(onClose).toHaveBeenCalled()
  })

  it('lets the user turn usage statistics off and back on', async () => {
    const user = userEvent.setup()
    render(<AboutSheet onClose={vi.fn()} />)
    const on = screen.getByRole('switch', { name: UI.analyticsTitle, checked: true })
    expect(on.textContent).toBe('')
    const copy = on.previousElementSibling
    expect(copy?.querySelector('p:first-child')?.textContent).toBe(UI.analyticsTitle)
    expect(copy?.querySelector('p:last-child')?.textContent).toBe(UI.analyticsBody)
    await user.click(on)
    const off = screen.getByRole('switch', { name: UI.analyticsTitle, checked: false })
    await user.click(off)
    expect(
      screen.getByRole('switch', { name: UI.analyticsTitle, checked: true }),
    ).toBeTruthy()
  })

  it('warns when statistics could only be disabled for this session', async () => {
    const user = userEvent.setup()
    render(<AboutSheet onClose={vi.fn()} />)
    const toggle = screen.getByRole('switch', { name: UI.analyticsTitle })
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    await user.click(toggle)
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText(UI.analyticsNotSaved)).toBeTruthy()
    write.mockRestore()
    await user.click(toggle)
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByText(UI.analyticsNotSaved)).toBeNull()
  })

  it('saves language, theme, vibration, and note sound', async () => {
    const user = userEvent.setup()
    render(<AboutSheet onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: UI.themeLight }))
    await user.click(screen.getByRole('switch', { name: UI.hapticTitle, checked: true }))
    await user.click(
      screen.getByRole('switch', { name: UI.noteSoundTitle, checked: true }),
    )
    await user.click(screen.getByRole('button', { name: UI.localeRu }))
    expect(readPreferences()).toEqual({
      ...DEFAULT_PREFERENCES,
      locale: 'ru',
      theme: 'light',
      hapticOnTune: false,
      noteSound: false,
    })
    expect(screen.getByRole('heading', { name: copyFor('ru').settings })).toBeTruthy()
  })
})

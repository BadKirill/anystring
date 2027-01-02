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

it('EC-concert-controls saves shortcuts, custom values and switches language without losing A4', async () => {
  const user = userEvent.setup()
  render(<AboutSheet onClose={vi.fn()} />)
  const picker = screen.getByRole('combobox', { name: 'Concert pitch (A4)' })
  expect(picker).toHaveProperty('value', '440')
  for (const hz of [432, 440, 442, 443]) {
    const button = screen.getByRole('button', { name: String(hz) + ' Hz' })
    await user.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(readPreferences().concertPitchHz).toBe(hz)
    expect(picker).toHaveProperty('value', String(hz))
  }
  await user.selectOptions(picker, '400')
  await user.click(screen.getByRole('button', { name: UI.localeRu }))
  const ru = screen.getByRole('combobox', { name: 'Камертон (A4)' })
  expect(ru).toHaveProperty('value', '400')
  await user.selectOptions(ru, '480')
  expect(readPreferences().concertPitchHz).toBe(480)
  await user.click(screen.getByRole('button', { name: '440 Гц' }))
  expect(ru).toHaveProperty('value', '440')
})

it('EC-concert-quota warns on a refused write, keeps the last setting and allows retry', async () => {
  const user = userEvent.setup()
  render(<AboutSheet onClose={vi.fn()} />)
  const select = screen.getByRole('combobox', { name: 'Concert pitch (A4)' })
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full')
  })
  await user.selectOptions(select, '433')
  expect(select).toHaveProperty('value', '440')
  expect(screen.getByRole('alert').textContent).toContain('Could not save')
  write.mockRestore()
  await user.selectOptions(select, '433')
  expect(select).toHaveProperty('value', '433')
  expect(screen.queryByRole('alert')).toBeNull()
})

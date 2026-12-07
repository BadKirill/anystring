import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DEFAULT_PREFERENCES } from '../core/preferences'
import { writePreferences } from '../storage/preferencesStore'
import { useDocumentPreferences } from './usePreferences'

function themeMeta(): HTMLMetaElement {
  const meta = document.createElement('meta')
  meta.name = 'theme-color'
  document.head.append(meta)
  return meta
}

describe('useDocumentPreferences', () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme
    document.documentElement.lang = 'en'
    document.querySelector('meta[name="theme-color"]')?.remove()
  })

  it('EC-pref-theme-light paints a light document and updates the theme color', () => {
    const meta = themeMeta()
    writePreferences({ ...DEFAULT_PREFERENCES, theme: 'light', locale: 'ru' })
    renderHook(() => useDocumentPreferences())
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.lang).toBe('ru')
    expect(meta.content).toBe('#f4f7f5')
  })

  it('paints the dark default when the page has no theme-color tag', () => {
    renderHook(() => useDocumentPreferences())
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.lang).toBe('en')
    expect(document.querySelector('meta[name="theme-color"]')).toBeNull()
  })
})

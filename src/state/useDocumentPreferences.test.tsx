import { memoryStorage } from '../test/memoryStorage'
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_PREFERENCES } from '../core/preferences'
import { writePreferences, PREFERENCES_KEY } from '../storage/preferencesStore'
import { useDocumentPreferences, usePreferences } from './usePreferences'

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

it('EC-preference-snapshot avoids storage reads on rerender while keeping the current choice', () => {
  const store = memoryStorage()
  vi.stubGlobal('localStorage', store)
  const reads = vi.spyOn(store, 'getItem')
  const hook = renderHook(usePreferences)
  const old = hook.result.current
  reads.mockClear()
  for (let i = 0; i < 12; i++) hook.rerender()
  expect(reads).not.toHaveBeenCalled()
  expect(hook.result.current).toBe(old)
  act(() => {
    writePreferences({ ...DEFAULT_PREFERENCES, locale: 'ru' })
  })
  expect(hook.result.current.locale).toBe('ru')
  hook.unmount()
  store.clear()
  expect(renderHook(usePreferences).result.current.locale).toBe('en')
})

it('EC-preference-events follows another window, storage clear and foreground restore, then unsubscribes', () => {
  const store = memoryStorage()
  vi.stubGlobal('localStorage', store)
  const reads = vi.spyOn(store, 'getItem')
  const first = renderHook(usePreferences)
  const second = renderHook(usePreferences)
  const change = (key: string | null) => {
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key }))
    })
  }
  reads.mockClear()
  change('other')
  expect(reads).not.toHaveBeenCalled()
  store.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'light' }))
  change(PREFERENCES_KEY)
  expect(first.result.current.theme).toBe('light')
  expect(second.result.current.theme).toBe('light')
  expect(reads).toHaveBeenCalledTimes(1)
  first.unmount()
  store.clear()
  change(null)
  expect(second.result.current.theme).toBe('dark')
  store.setItem(PREFERENCES_KEY, JSON.stringify({ locale: 'ru' }))
  act(() => {
    window.dispatchEvent(new Event('pageshow'))
  })
  expect(second.result.current.locale).toBe('ru')
  store.clear()
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(second.result.current.locale).toBe('en')
  second.unmount()
  reads.mockClear()
  change(PREFERENCES_KEY)
  expect(reads).not.toHaveBeenCalled()
})

import { describe, expect, it } from 'vitest'

import { DEFAULT_PREFERENCES, normalizePreferences } from './preferences'

describe('normalizePreferences', () => {
  it('EC-pref-unknown drops a locale, theme, or flag that is not a real choice', () => {
    expect(
      normalizePreferences({
        locale: 'de',
        theme: 'sepia',
        hapticOnTune: 'yes',
        noteSound: 0,
      }),
    ).toEqual(DEFAULT_PREFERENCES)
  })

  it('EC-pref-partial keeps a valid locale and fills the rest from the defaults', () => {
    expect(normalizePreferences({ locale: 'ru' })).toEqual({
      ...DEFAULT_PREFERENCES,
      locale: 'ru',
    })
  })

  it('keeps an explicit off for vibration and note sound', () => {
    expect(
      normalizePreferences({
        locale: 'en',
        theme: 'light',
        hapticOnTune: false,
        noteSound: false,
      }),
    ).toEqual({
      locale: 'en',
      theme: 'light',
      hapticOnTune: false,
      noteSound: false,
    })
  })

  it('treats a non-object as the defaults', () => {
    expect(normalizePreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(normalizePreferences('ru')).toEqual(DEFAULT_PREFERENCES)
  })
})

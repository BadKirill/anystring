import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_PREFERENCES } from '../core/preferences'
import { memoryStorage } from '../test/memoryStorage'
import {
  readPreferences,
  subscribePreferences,
  writePreferences,
} from './preferencesStore'

describe('preferencesStore', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
  })

  it('EC-pref-missing reads the defaults when nothing is stored', () => {
    expect(readPreferences()).toEqual(DEFAULT_PREFERENCES)
  })

  it('EC-pref-corrupt reads the defaults when the stored value is not JSON', () => {
    localStorage.setItem('anystring.v2.preferences', '{')
    expect(readPreferences()).toEqual(DEFAULT_PREFERENCES)
  })

  it('round-trips a saved choice', () => {
    writePreferences({
      locale: 'ru',
      theme: 'light',
      hapticOnTune: false,
      noteSound: false,
      concertPitchHz: 442,
    })
    expect(readPreferences()).toEqual({
      locale: 'ru',
      theme: 'light',
      hapticOnTune: false,
      noteSound: false,
      concertPitchHz: 442,
    })
  })

  it('returns the same object until the stored value changes', () => {
    const first = readPreferences()
    expect(readPreferences()).toBe(first)
    writePreferences({ ...DEFAULT_PREFERENCES, locale: 'ru' })
    const next = readPreferences()
    expect(next).not.toBe(first)
    expect(readPreferences()).toBe(next)
  })

  it('notifies a subscriber once per successful write', () => {
    const heard = vi.fn()
    const stop = subscribePreferences(heard)
    writePreferences({ ...DEFAULT_PREFERENCES, theme: 'light' })
    stop()
    writePreferences({ ...DEFAULT_PREFERENCES, theme: 'dark' })
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('reads the defaults when storage itself throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => undefined,
      clear: () => undefined,
      key: () => null,
      length: 0,
    })
    expect(readPreferences()).toEqual(DEFAULT_PREFERENCES)
  })

  it('EC-pref-denied keeps the previous choice when storage refuses the write', () => {
    const blocked = memoryStorage()
    blocked.setItem = () => {
      throw new Error('quota')
    }
    vi.stubGlobal('localStorage', blocked)
    writePreferences({
      ...DEFAULT_PREFERENCES,
      locale: 'ru',
    })
    expect(readPreferences().locale).toBe('en')
  })
})

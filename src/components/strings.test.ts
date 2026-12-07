import { describe, expect, it } from 'vitest'

import { copyFor, type UiCopy } from './strings'

describe('copyFor', () => {
  it('EC-pref-locale-ru translates every user-facing string', () => {
    const english = copyFor('en')
    const russian = copyFor('ru')
    const keys = Object.keys(english) as (keyof UiCopy)[]
    expect(Object.keys(russian)).toEqual(keys)
    for (const key of keys) {
      expect(russian[key].length).toBeGreaterThan(0)
    }
    expect(russian.settings).toBe('Настройки')
    expect(russian.startListening).toBe('Начать настройку')
    expect(russian.guitar).toBe('Гитара')
    expect(russian.appName).toBe(english.appName)
    expect(russian.customName).toBe(english.customName)
    expect(russian.localeEn).toBe('Eng')
    expect(russian.localeRu).toBe('Ru')
  })
})

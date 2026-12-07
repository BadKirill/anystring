export const LOCALES = ['en', 'ru'] as const
export type Locale = (typeof LOCALES)[number]

export const THEMES = ['dark', 'light'] as const
export type Theme = (typeof THEMES)[number]

export interface AppPreferences {
  locale: Locale
  theme: Theme
  hapticOnTune: boolean
  noteSound: boolean
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  locale: 'en',
  theme: 'dark',
  hapticOnTune: true,
  noteSound: true,
}

function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'ru'
}

function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light'
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

export function normalizePreferences(value: unknown): AppPreferences {
  if (typeof value !== 'object' || value === null) {
    return DEFAULT_PREFERENCES
  }
  const record = value as Record<string, unknown>
  return {
    locale: isLocale(record.locale) ? record.locale : DEFAULT_PREFERENCES.locale,
    theme: isTheme(record.theme) ? record.theme : DEFAULT_PREFERENCES.theme,
    hapticOnTune: flag(record.hapticOnTune, DEFAULT_PREFERENCES.hapticOnTune),
    noteSound: flag(record.noteSound, DEFAULT_PREFERENCES.noteSound),
  }
}

import { A4_FREQUENCY_HZ } from './music/frequency'

export const MIN_CONCERT_PITCH = 400
export const MAX_CONCERT_PITCH = 480

export const LOCALES = ['en', 'ru'] as const
export type Locale = (typeof LOCALES)[number]

export const THEMES = ['dark', 'light'] as const
export type Theme = (typeof THEMES)[number]

export interface AppPreferences {
  locale: Locale
  theme: Theme
  hapticOnTune: boolean
  concertPitchHz: number
  noteSound: boolean
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  locale: 'en',
  theme: 'dark',
  hapticOnTune: true,
  concertPitchHz: A4_FREQUENCY_HZ,
  noteSound: true,
}

function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'ru'
}

function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light'
}

function isConcertPitch(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_CONCERT_PITCH &&
    value <= MAX_CONCERT_PITCH
  )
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
    concertPitchHz: isConcertPitch(record.concertPitchHz)
      ? record.concertPitchHz
      : DEFAULT_PREFERENCES.concertPitchHz,
    noteSound: flag(record.noteSound, DEFAULT_PREFERENCES.noteSound),
  }
}

import type { AppPreferences, Theme } from '../core/preferences'

const THEME_COLOR: Record<Theme, string> = {
  dark: '#0d1412',
  light: '#f4f7f5',
}

export function applyDocumentPreferences(preferences: AppPreferences): void {
  const root = document.documentElement
  root.dataset.theme = preferences.theme
  root.lang = preferences.locale
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta instanceof HTMLMetaElement) {
    meta.content = THEME_COLOR[preferences.theme]
  }
}

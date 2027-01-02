import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  type AppPreferences,
} from '../core/preferences'

export const PREFERENCES_KEY = 'anystring.v2.preferences'

let cachedRaw: string | null | undefined
let cached = DEFAULT_PREFERENCES
const listeners = new Set<() => void>()

function readRaw(): string | null {
  try {
    return localStorage.getItem(PREFERENCES_KEY)
  } catch {
    return null
  }
}

function parseStored(raw: string | null): AppPreferences {
  if (raw === null) {
    return DEFAULT_PREFERENCES
  }
  try {
    return normalizePreferences(JSON.parse(raw) as unknown)
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function readPreferences(): AppPreferences {
  const raw = readRaw()
  if (cachedRaw !== undefined && raw === cachedRaw) {
    return cached
  }
  cachedRaw = raw
  cached = parseStored(raw)
  return cached
}

// A subscribed UI can read this snapshot on every audio update without
// crossing the synchronous storage boundary again.
export function preferenceSnapshot(): AppPreferences {
  return listeners.size ? cached : readPreferences()
}

export function writePreferences(next: AppPreferences): void {
  const normalized = normalizePreferences(next)
  const raw = JSON.stringify(normalized)
  try {
    localStorage.setItem(PREFERENCES_KEY, raw)
  } catch {
    return
  }
  cachedRaw = raw
  cached = normalized
  for (const listener of listeners) {
    listener()
  }
}

export function subscribePreferences(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

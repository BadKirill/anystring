import { INITIAL_REVIEW_STATE, isReviewState, type ReviewState } from '../core/review'
import {
  ACCEPTED_KEY,
  needsPrivacyNotice,
  POLICY_ACCEPTED,
  readPrivacyAccepted,
} from './privacyNotice'

const ENABLED_KEY = 'anystring.v2.analyticsEnabled'
const CLIENT_KEY = 'anystring.v2.analyticsClientId'
const REVIEW_KEY = 'anystring.v2.reviewState'

function readRaw(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}

function writeRaw(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    return
  }
}

// A failed preference write must not leave the previous opt-in in effect.
let sessionOnlyOptOut = false
let revision = 0
const listeners = new Set<() => void>()

export function analyticsRevision(): number {
  return revision
}

function permissionChanged(): void {
  revision += 1
  listeners.forEach((listener) => {
    listener()
  })
}

export function onAnalyticsChange(listener: () => void): () => void {
  const sync = (event: StorageEvent) => {
    if (event.key === ENABLED_KEY || event.key === ACCEPTED_KEY || event.key === null)
      permissionChanged()
  }
  listeners.add(listener)
  window.addEventListener('storage', sync)
  window.addEventListener(POLICY_ACCEPTED, listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', sync)
    window.removeEventListener(POLICY_ACCEPTED, listener)
  }
}

export function analyticsPreferenceOn(): boolean {
  try {
    return !sessionOnlyOptOut && localStorage.getItem(ENABLED_KEY) !== '0'
  } catch {
    return false
  }
}

export function isAnalyticsEnabled(): boolean {
  return analyticsPreferenceOn() && !needsPrivacyNotice(readPrivacyAccepted())
}

export function setAnalyticsEnabled(enabled: boolean): boolean {
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0')
    sessionOnlyOptOut = false
    return true
  } catch {
    sessionOnlyOptOut = true
    return false
  } finally {
    permissionChanged()
  }
}

export function analyticsClientId(createId: () => string): string | null {
  try {
    const stored = localStorage.getItem(CLIENT_KEY)
    if (stored !== null && stored !== '') {
      return stored
    }
    const created = createId()
    localStorage.setItem(CLIENT_KEY, created)
    return created
  } catch {
    return null
  }
}

export function readReviewState(): ReviewState {
  const parsed = readRaw(REVIEW_KEY)
  return isReviewState(parsed) ? parsed : INITIAL_REVIEW_STATE
}

export function writeReviewState(state: ReviewState): void {
  writeRaw(REVIEW_KEY, state)
}

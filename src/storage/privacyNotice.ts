export const PRIVACY_POLICY_VERSION = '2026-12-30'

export const POLICY_ACCEPTED = 'anystring:policy-accepted'

export const ACCEPTED_KEY = 'anystring.v2.privacyAccepted'

export function needsPrivacyNotice(accepted: string | null): boolean {
  return accepted !== PRIVACY_POLICY_VERSION
}

export function readPrivacyAccepted(): string | null {
  try {
    const stored = localStorage.getItem(ACCEPTED_KEY)
    return stored === '' ? null : stored
  } catch {
    return null
  }
}

export function acceptPrivacyNotice(): boolean {
  try {
    localStorage.setItem(ACCEPTED_KEY, PRIVACY_POLICY_VERSION)
    window.dispatchEvent(new Event(POLICY_ACCEPTED))
    return true
  } catch {
    return false
  }
}

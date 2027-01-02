import { useLayoutEffect, useSyncExternalStore } from 'react'

import type { AppPreferences } from '../core/preferences'
import { applyDocumentPreferences } from '../platform/documentPreferences'
import { preferenceSnapshot, subscribePreferences } from '../storage/preferencesStore'

export function usePreferences(): AppPreferences {
  return useSyncExternalStore(
    subscribePreferences,
    preferenceSnapshot,
    preferenceSnapshot,
  )
}

export function useDocumentPreferences(): void {
  const preferences = usePreferences()
  useLayoutEffect(() => {
    applyDocumentPreferences(preferences)
  }, [preferences])
}

import { useLayoutEffect, useSyncExternalStore } from 'react'

import type { AppPreferences } from '../core/preferences'
import { applyDocumentPreferences } from '../platform/documentPreferences'
import { readPreferences, subscribePreferences } from '../storage/preferencesStore'

export function usePreferences(): AppPreferences {
  return useSyncExternalStore(subscribePreferences, readPreferences, readPreferences)
}

export function useDocumentPreferences(): void {
  const preferences = usePreferences()
  useLayoutEffect(() => {
    applyDocumentPreferences(preferences)
  }, [preferences])
}

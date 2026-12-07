import { usePreferences } from '../state/usePreferences'
import { copyFor, type UiCopy } from './strings'

export function useUi(): UiCopy {
  return copyFor(usePreferences().locale)
}

import { belongsInMyTunings, type Tuning } from '../core/tunings'
import { ensureStoredId, tuningFingerprint, upsertInList } from './tuningData'
import { readSnapshot, resolveActive, writeSnapshot } from './tuningSnapshot'

export { mergePickerTunings, normalizeTuning, upsertInList } from './tuningData'
export { migrateLegacyTunings, readSavedSnapshot } from './tuningSnapshot'

export function readCustomTunings(): Tuning[] {
  return readSnapshot().tunings
}

export function saveCustomTuning(tuning: Tuning): void {
  const stored = ensureStoredId(tuning)
  if (!belongsInMyTunings(stored)) {
    return
  }
  writeSnapshot({ tunings: upsertInList(readCustomTunings(), stored), active: stored })
}

export function deleteCustomTuning(id: string): void {
  const { tunings, active } = readSnapshot()
  writeSnapshot({
    tunings: tunings.filter((entry) => entry.id !== id),
    active: active?.id === id ? null : active,
  })
}

export function renameCustomTuning(id: string, name: string): Tuning | null {
  const { tunings, active } = readSnapshot()
  const existing = tunings.find((entry) => entry.id === id)
  if (!existing) {
    return null
  }
  const updated: Tuning = { ...existing, name }
  // Renaming onto another saved tuning must not silently remove its id.
  const duplicate = tunings.some(
    (entry) => entry.id !== id && tuningFingerprint(entry) === tuningFingerprint(updated),
  )
  if (duplicate) {
    return null
  }
  writeSnapshot({
    tunings: tunings.map((entry) => (entry.id === id ? updated : entry)),
    active: active?.id === id ? updated : active,
  })
  return updated
}

export function readActiveTuning(): Tuning | null {
  return readSnapshot().active
}

export function writeActiveTuning(tuning: Tuning): void {
  const tunings = readCustomTunings()
  const active = resolveActive(tunings, tuning.id)
  writeSnapshot({ tunings, active })
}

let lastCustomIdMs = 0
let customIdSeq = 0

export function createCustomId(now = Date.now()): string {
  if (now === lastCustomIdMs) {
    customIdSeq += 1
  } else {
    lastCustomIdMs = now
    customIdSeq = 0
  }
  const suffix = customIdSeq === 0 ? '' : `-${String(customIdSeq)}`
  return `custom-${String(now)}${suffix}`
}

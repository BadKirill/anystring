import { isDraftTuning, PRESET_TUNINGS, type Tuning } from '../core/tunings'
import {
  dedupeTuningList,
  ensureStoredId,
  normalizeTuning,
  tuningsFromRaw,
  upsertInList,
} from './tuningData'

const LIST_KEY = 'anystring.v2.customTunings'
const ACTIVE_KEY = 'anystring.v2.activeTuning'
const LIST_SESSION_KEY = 'anystring.v2.customTunings.session'
const ACTIVE_SESSION_KEY = 'anystring.v2.activeTuning.session'

const LEGACY_LIST_KEYS = ['anytune.v2.customTunings', 'anytune.customTunings']
const LEGACY_LIST_SESSION_KEYS = [
  'anytune.v2.customTunings.session',
  'anytune.customTunings.session',
]
const LEGACY_ACTIVE_KEYS = ['anytune.v2.activeTuning', 'anytune.lastActiveTuning']
const LEGACY_ACTIVE_SESSION_KEYS = [
  'anytune.v2.activeTuning.session',
  'anytune.lastActiveTuning.session',
]
const ACTIVE_KEYS = [
  ACTIVE_KEY,
  ACTIVE_SESSION_KEY,
  ...LEGACY_ACTIVE_KEYS,
  ...LEGACY_ACTIVE_SESSION_KEYS,
]

interface TuningListFile {
  v: 2
  activeId?: string | null
  tunings: Tuning[]
}

type Store = 'localStorage' | 'sessionStorage'

function readRaw(store: Store, key: string): unknown {
  try {
    const raw = globalThis[store].getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}

function writeRaw(store: Store, key: string, value: unknown): boolean {
  try {
    globalThis[store].setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function removeKeys(store: Store, keys: string[]): void {
  try {
    for (const key of keys) {
      globalThis[store].removeItem(key)
    }
  } catch {
    // Blocked storage must not prevent the tuner from working.
  }
}

interface Snapshot {
  tunings: Tuning[]
  active: Tuning | null
}

export function resolveActive(
  tunings: Tuning[],
  id: string | null | undefined,
): Tuning | null {
  return (
    PRESET_TUNINGS.find((preset) => preset.id === id) ??
    tunings.find((entry) => entry.id === id) ??
    null
  )
}

function readStoredActive(store: Store): Tuning | null {
  for (const key of ACTIVE_KEYS) {
    const parsed = normalizeTuning(readRaw(store, key))
    if (parsed && !isDraftTuning(parsed)) {
      return ensureStoredId(parsed)
    }
  }
  return null
}

function readSnapshotFile(store: Store, key: string): Snapshot | null {
  const raw = readRaw(store, key) as Partial<TuningListFile> | null
  if (!Array.isArray(raw) && !Array.isArray(raw?.tunings)) {
    return null
  }
  const tunings = dedupeTuningList(tuningsFromRaw(raw))
  // Resolve the id against current presets and this list, never a stale tab's copy.
  const activeId = raw.activeId
  const id = activeId === undefined ? readStoredActive(store)?.id : activeId
  return { tunings, active: resolveActive(tunings, id) }
}

function readLegacySnapshot(): Snapshot {
  const active = readStoredActive('localStorage') ?? readStoredActive('sessionStorage')
  const local = LEGACY_LIST_KEYS.flatMap((key) =>
    tuningsFromRaw(readRaw('localStorage', key)),
  )
  const session = LEGACY_LIST_SESSION_KEYS.flatMap((key) =>
    tuningsFromRaw(readRaw('sessionStorage', key)),
  )
  const tunings = dedupeTuningList([...local, ...session])
  return { tunings: active ? upsertInList(tunings, active) : tunings, active }
}

function readSavedFile(): Snapshot | null {
  // Even an empty durable list wins. Never union in a stale tab's session.
  return (
    readSnapshotFile('localStorage', LIST_KEY) ??
    readSnapshotFile('sessionStorage', LIST_SESSION_KEY)
  )
}

export function readSnapshot(): Snapshot {
  return readSavedFile() ?? readLegacySnapshot()
}

export function writeSnapshot({ tunings, active }: Snapshot): void {
  const file: TuningListFile = {
    v: 2,
    tunings,
    activeId: active?.id ?? null,
  }
  if (writeRaw('localStorage', LIST_KEY, file)) {
    removeKeys('localStorage', LEGACY_LIST_KEYS)
  }
  if (writeRaw('sessionStorage', LIST_SESSION_KEY, file)) {
    removeKeys('sessionStorage', LEGACY_LIST_SESSION_KEYS)
  }
  // Keep v2 active-only recovery for environments that reject list writes.
  if (active) {
    writeRaw('localStorage', ACTIVE_KEY, active)
    writeRaw('sessionStorage', ACTIVE_SESSION_KEY, active)
  } else {
    removeKeys('localStorage', ACTIVE_KEYS)
    removeKeys('sessionStorage', ACTIVE_KEYS)
  }
}

export function migrateLegacyTunings(): void {
  if (!readSnapshotFile('localStorage', LIST_KEY)) {
    const snapshot = readSnapshot()
    if (snapshot.active || snapshot.tunings.length > 0) {
      writeSnapshot(snapshot)
    }
  }
}

export function readSavedSnapshot(): Tuning[] | null {
  return readSavedFile()?.tunings ?? null
}

import { isNoteName, MAX_OCTAVE, MIN_OCTAVE } from '../core/music'
import { isInstrument, type Tuning } from '../core/tunings'
import {
  appearsInPicker,
  belongsInMyTunings,
  isDraftTuning,
  isSavedCustomTuning,
  isUnmodifiedPreset,
} from '../core/tunings/custom'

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

function parseOctave(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function isStoredOctave(octave: number | null): octave is number {
  return (
    octave !== null &&
    Number.isInteger(octave) &&
    octave >= MIN_OCTAVE &&
    octave <= MAX_OCTAVE
  )
}

function normalizeString(value: unknown): Tuning['strings'][number] | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const pitch = (value as { pitch?: { note?: unknown; octave?: unknown } }).pitch
  if (typeof pitch?.note !== 'string' || !isNoteName(pitch.note)) {
    return null
  }
  const octave = parseOctave(pitch.octave)
  if (!isStoredOctave(octave)) {
    return null
  }
  return { pitch: { note: pitch.note, octave } }
}

export function normalizeTuning(value: unknown): Tuning | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const tuning = value as Partial<Tuning>
  if (
    typeof tuning.id !== 'string' ||
    typeof tuning.name !== 'string' ||
    !isInstrument(tuning.instrument) ||
    !Array.isArray(tuning.strings) ||
    tuning.strings.length === 0
  ) {
    return null
  }

  const strings = tuning.strings
    .map(normalizeString)
    .filter((entry): entry is Tuning['strings'][number] => entry !== null)
  if (strings.length === 0) {
    return null
  }

  return {
    id: tuning.id,
    name: tuning.name,
    instrument: tuning.instrument,
    strings,
  }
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

function tuningsFromRaw(raw: unknown): Tuning[] {
  if (!raw) {
    return []
  }
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as Partial<TuningListFile>).tunings)
      ? (raw as Partial<TuningListFile>).tunings
      : null
  if (!list) {
    return []
  }
  return list
    .map(normalizeTuning)
    .filter((entry): entry is Tuning => entry !== null)
    .map(ensureStoredId)
    .filter(belongsInMyTunings)
}

function tuningFingerprint(tuning: Tuning): string {
  return `${tuning.instrument}|${tuning.name}|${tuning.strings
    .map((string) => `${string.pitch.note}:${String(string.pitch.octave)}`)
    .join('|')}`
}

function dedupeTuningList(tunings: Tuning[]): Tuning[] {
  const byFingerprint = new Map<string, Tuning>()
  for (const tuning of tunings) {
    if (!belongsInMyTunings(tuning)) {
      continue
    }
    const stored = ensureStoredId(tuning)
    byFingerprint.set(tuningFingerprint(stored), stored)
  }
  return [...byFingerprint.values()]
}

function ensureStoredId(tuning: Tuning): Tuning {
  if (isDraftTuning(tuning) || isUnmodifiedPreset(tuning)) {
    return tuning
  }
  if (tuning.id.startsWith('custom-') || isSavedCustomTuning(tuning)) {
    return tuning
  }
  return { ...tuning, id: `custom-legacy-${tuningFingerprint(tuning)}` }
}

interface Snapshot {
  tunings: Tuning[]
  active: Tuning | null
}

function readStoredActive(store: Store, keys: string[]): Tuning | null {
  for (const key of keys) {
    const parsed = normalizeTuning(readRaw(store, key))
    if (parsed && belongsInMyTunings(parsed)) {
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
  // Old v2 lists kept the active tuning separately. Resolve it by id against
  // this list only: another tab may have since renamed or deleted the entry.
  const activeId = raw.activeId
  const id = activeId === undefined ? readStoredActive(store, ACTIVE_KEYS)?.id : activeId
  return { tunings, active: tunings.find((entry) => entry.id === id) ?? null }
}

function readLegacySnapshot(): Snapshot {
  const active =
    readStoredActive('localStorage', ACTIVE_KEYS) ??
    readStoredActive('sessionStorage', ACTIVE_KEYS)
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

function readSnapshot(): Snapshot {
  return readSavedFile() ?? readLegacySnapshot()
}

function writeSnapshot({ tunings, active }: Snapshot): void {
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
    if (snapshot.tunings.length > 0) {
      writeSnapshot(snapshot)
    }
  }
}

export function readSavedSnapshot(): Tuning[] | null {
  return readSavedFile()?.tunings ?? null
}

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
  const active = tunings.find((entry) => entry.id === tuning.id) ?? null
  writeSnapshot({ tunings, active })
}

export function mergePickerTunings(saved: Tuning[], active: Tuning): Tuning[] {
  if (!appearsInPicker(active) || saved.some((entry) => entry.id === active.id)) {
    return saved
  }
  return dedupeTuningList([...saved, active])
}

export function upsertInList(list: Tuning[], tuning: Tuning): Tuning[] {
  const stored = ensureStoredId(tuning)
  if (!appearsInPicker(stored)) {
    return list
  }
  return dedupeTuningList([...list.filter((entry) => entry.id !== stored.id), stored])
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

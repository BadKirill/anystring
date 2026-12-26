import { isNoteName, MAX_OCTAVE, MIN_OCTAVE } from '../core/music'
import { isInstrument, type Tuning } from '../core/tunings'
import {
  appearsInPicker,
  belongsInMyTunings,
  isDraftTuning,
  isSavedCustomTuning,
  isUnmodifiedPreset,
} from '../core/tunings/custom'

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

export function tuningsFromRaw(raw: unknown): Tuning[] {
  if (!raw) {
    return []
  }
  const list = Array.isArray(raw) ? raw : (raw as { tunings?: unknown }).tunings
  if (!Array.isArray(list)) {
    return []
  }
  return list.map(normalizeTuning).filter((entry): entry is Tuning => entry !== null)
}

export function tuningFingerprint(tuning: Tuning): string {
  return `${tuning.instrument}|${tuning.name}|${tuning.strings
    .map((string) => `${string.pitch.note}:${String(string.pitch.octave)}`)
    .join('|')}`
}

export function dedupeTuningList(tunings: Tuning[]): Tuning[] {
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

export function ensureStoredId(tuning: Tuning): Tuning {
  if (
    isSavedCustomTuning(tuning) ||
    isDraftTuning(tuning) ||
    isUnmodifiedPreset(tuning)
  ) {
    return tuning
  }
  return { ...tuning, id: `custom-legacy-${tuningFingerprint(tuning)}` }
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

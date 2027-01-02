import { pitchToMidi } from '../music'
import type { Tuning } from './types'

export interface StringWarning {
  reason: 'octave' | 'other-string'
  semitones: number
}

// Leave a 30-cent gap between neighbouring note bands. This is a plausibility
// check on a confirmed reading and never contributes to the in-tune decision.
const MATCH_CENTS = 35

export function stringWarning(
  tuning: Tuning,
  index: number,
  cents: number,
): StringWarning | null {
  const selected = tuning.strings[index]
  if (!selected || !Number.isFinite(cents)) return null
  const semitones = Math.round(cents / 100)
  if (!semitones || Math.abs(cents - semitones * 100) > MATCH_CENTS) return null
  if (semitones % 12 === 0) return { reason: 'octave', semitones }
  const heard = pitchToMidi(selected.pitch) + semitones
  return tuning.strings.some((s) => pitchToMidi(s.pitch) === heard)
    ? { reason: 'other-string', semitones }
    : null
}

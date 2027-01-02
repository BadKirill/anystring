import {
  centsBetween,
  nearestPitch,
  pitchesEqual,
  pitchToFrequency,
  type Pitch,
} from '../music'
import type { Tuning } from './types'

export type TuneDirection = 'tighten' | 'loosen' | 'in-tune'

export interface StringAnalysis {
  stringIndex: number

  cents: number
  direction: TuneDirection
}

export interface ChromaticAnalysis {
  pitch: Pitch

  cents: number
  direction: TuneDirection
}

export interface UnisonAnalysis extends ChromaticAnalysis {
  stringIndex: null
  candidates: readonly number[]
}

export const IN_TUNE_CENTS = 8

function directionFor(cents: number): TuneDirection {
  if (Math.abs(cents) <= IN_TUNE_CENTS) {
    return 'in-tune'
  }
  return cents < 0 ? 'tighten' : 'loosen'
}

export function analyzeString(
  frequency: number,
  tuning: Tuning,
  stringIndex: number,
): StringAnalysis | null {
  const string = tuning.strings[stringIndex]
  if (!string) {
    return null
  }
  const cents = centsBetween(frequency, pitchToFrequency(string.pitch))
  return { stringIndex, cents, direction: directionFor(cents) }
}

function preferCurrent(
  frequency: number,
  tuning: Tuning,
  previous: number | undefined,
  nearest: StringAnalysis,
): StringAnalysis {
  if (previous === undefined || previous === nearest.stringIndex) return nearest
  const current = analyzeString(frequency, tuning, previous)
  if (!current) return nearest
  // At the midpoint jitter can reverse the instruction on every update.
  // Keep a narrower margin for adjacent semitones in a custom tuning.
  const interval = Math.abs(current.cents - nearest.cents)
  const margin = Math.min(15, interval / 10)
  return Math.abs(current.cents) - Math.abs(nearest.cents) <= 2 * margin
    ? current
    : nearest
}

export function analyze(
  frequency: number,
  tuning: Tuning,
  previous?: number,
): StringAnalysis | UnisonAnalysis | null {
  let best: { index: number; cents: number; pitch: Pitch } | null = null
  const candidates: number[] = []
  for (const [index, string] of tuning.strings.entries()) {
    const cents = centsBetween(frequency, pitchToFrequency(string.pitch))
    if (!best || Math.abs(cents) < Math.abs(best.cents)) {
      best = { index, cents, pitch: string.pitch }
      candidates.length = 0
      candidates.push(index)
    } else if (pitchesEqual(string.pitch, best.pitch)) {
      candidates.push(index)
    }
  }
  if (!best) {
    return null
  }
  const { index, cents, pitch } = best
  const direction = directionFor(cents)
  if (candidates.length > 1) {
    return { stringIndex: null, candidates, pitch, cents, direction }
  }
  return preferCurrent(frequency, tuning, previous, {
    stringIndex: index,
    cents,
    direction,
  })
}

export function analyzeChromatic(frequency: number): ChromaticAnalysis {
  const pitch = nearestPitch(frequency)
  const cents = centsBetween(frequency, pitchToFrequency(pitch))
  return { pitch, cents, direction: directionFor(cents) }
}

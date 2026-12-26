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

export function analyze(
  frequency: number,
  tuning: Tuning,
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
  return { stringIndex: index, cents, direction }
}

export function analyzeChromatic(frequency: number): ChromaticAnalysis {
  const pitch = nearestPitch(frequency)
  const cents = centsBetween(frequency, pitchToFrequency(pitch))
  return { pitch, cents, direction: directionFor(cents) }
}

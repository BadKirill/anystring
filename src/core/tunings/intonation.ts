import { centsBetween } from '../music'
import { IN_TUNE_CENTS } from './analyzer'

export type Stage = 'open' | 'harmonic' | 'fretted' | 'done'
export type Verdict = 'flat' | 'centered' | 'sharp' | 'repeat'
export interface Intonation {
  stage: Stage
  waiting: boolean
  advice: 'play' | 'steady' | 'retune' | 'check-note'
  open: number
  harmonic: number
  samples: number[]
  lastAt: number
  results: number[]
}
export function beginCheck(results: number[] = []): Intonation {
  return {
    stage: 'open',
    waiting: false,
    advice: 'play',
    open: 0,
    harmonic: 0,
    samples: [],
    lastAt: 0,
    results,
  }
}

function side(delta: number) {
  if (Math.abs(delta) <= IN_TUNE_CENTS + 1e-10) return 'centered'
  return delta < 0 ? 'flat' : 'sharp'
}

export function verdict(results: readonly number[]): Verdict {
  const [a, b] = results
  if (a === undefined || b === undefined || Math.abs(a - b) > 5 || side(a) !== side(b))
    return 'repeat'
  return side(b)
}

function accept(state: Intonation, value: number): Intonation {
  const cleared = { ...state, waiting: true, advice: 'play' as const, samples: [] }
  if (state.stage === 'open') return { ...cleared, stage: 'harmonic', open: value }
  if (state.stage === 'harmonic') return { ...cleared, stage: 'fretted', harmonic: value }
  const delta = centsBetween(value, state.harmonic)
  return {
    ...cleared,
    stage: 'done',
    waiting: false,
    results: [...state.results.slice(-1), delta],
  }
}

function rejectReason(
  state: Intonation,
  freq: number,
  target: number,
): Intonation['advice'] | null {
  const ref = state.stage === 'open' ? target : state.open * 2
  const offset = Math.abs(centsBetween(freq, ref))
  if (state.stage === 'open' && offset <= 100)
    return offset <= IN_TUNE_CENTS + 1e-10 ? null : 'retune'
  const range = state.stage === 'harmonic' ? 25 : 75
  return offset > range ? 'check-note' : null
}

function sample(state: Intonation, hz: number, now: number): number[] {
  const close =
    now - state.lastAt <= 250 &&
    state.samples.every((n) => Math.abs(centsBetween(n, hz)) <= 4)
  return close ? [...state.samples, hz] : [hz]
}

function validFrequency(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

// Require release between the harmonic and fretted note. Their frequencies
// may be identical, so even a perfectly stable sustain cannot advance twice.
export function measureIntonation(
  state: Intonation,
  target: number,
  hz: number | null,
  now: number,
): Intonation {
  if (state.stage === 'done' || !validFrequency(target)) return state
  if (hz === null || !validFrequency(hz))
    return {
      ...state,
      lastAt: now,
      waiting: hz !== null && state.waiting,
      advice: 'play',
      samples: [],
    }
  if (state.waiting) return state
  const reason = rejectReason(state, hz, target)
  if (reason) return { ...state, lastAt: now, advice: reason, samples: [] }
  const samples = sample(state, hz, now)
  const next = { ...state, samples, lastAt: now }
  if (samples.length < 3) return { ...next, advice: 'steady' }
  const median = samples.sort((a, b) => a - b)[1] ?? hz
  return accept(next, median)
}

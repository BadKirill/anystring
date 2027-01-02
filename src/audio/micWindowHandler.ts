import type { Dispatch, SetStateAction } from 'react'

import { similarity } from './pitchCorrelation'
import { isPitchDetectionSuppressed } from './pitchGate'
import {
  createNoiseFloor,
  inspectWindow,
  frequencyJumpCents,
  removeDc,
  type PitchReading,
} from './pitchDetector'
import type { MicObserver, PitchState } from './pitchState'

const MEDIAN_WINDOW = 5

const MIN_CONFIRM_READINGS = 3
const MAX_JUMP_CENTS = 150
const FAST_CLARITY = 0.97
const FAST_SPREAD_CENTS = 12

// The two windows overlap by half. Check periodicity in the new samples
// of each window so the shared half cannot confirm a transient by itself.
function clearReading(
  jump: boolean,
  count: number,
  reading: PitchReading,
  samples: Float32Array,
  rate: number,
): boolean {
  if ((!jump && count >= 2) || reading.clarity < FAST_CLARITY) return false
  const fresh = removeDc(samples.subarray(samples.length / 2))
  return similarity(fresh, Math.round(rate / reading.frequency)) >= 0.9
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

function isStableJump(frequency: number, recent: number[]): boolean {
  if (recent.length === 0) {
    return true
  }
  return frequencyJumpCents(median(recent), frequency) <= MAX_JUMP_CENTS
}

function blankPitch(setState: Dispatch<SetStateAction<PitchState>>): void {
  setState((prev) => {
    if (prev.frequency === null && prev.clarity === null) return prev
    return {
      ...prev,
      frequency: null,
      clarity: null,
      readingId: (prev.readingId ?? 0) + 1,
    }
  })
}

function publishReading(
  recent: number[],
  reading: PitchReading,
  fast: boolean,
  setState: Dispatch<SetStateAction<PitchState>>,
): void {
  recent.push(reading.frequency)
  while (recent.length > MEDIAN_WINDOW) {
    recent.shift()
  }
  if (recent.length < MIN_CONFIRM_READINGS && !fast) {
    blankPitch(setState)
    return
  }
  const frequency = recent.length === 2 ? reading.frequency : median(recent)
  setState((prev) => ({
    ...prev,
    frequency,
    clarity: reading.clarity,
    readingId: (prev.readingId ?? 0) + 1,
  }))
}

function replacesPitch(recent: number[], candidate: number): boolean {
  // A short second, third or fourth partial can sound like another open
  // string. Reacquire these jumps without seeding a new note from decay.
  const base = median(recent)
  if (candidate < base) return frequencyJumpCents(candidate * 2, base) > 50
  return [2, 3, 4].every((n) => frequencyJumpCents(base * n, candidate) > 50)
}

function confirmedPair(previous: number | null, next: number | null): number | null {
  return previous !== null &&
    next !== null &&
    frequencyJumpCents(previous, next) <= FAST_SPREAD_CENTS
    ? previous
    : null
}

function sessionReader(recent: number[], observe?: MicObserver) {
  let scratch: Float32Array | undefined
  const noise = createNoiseFloor()
  return (samples: Float32Array, sampleRate: number) => {
    if (isPitchDetectionSuppressed()) {
      noise.reset()
      observe?.({ kind: 'frame', signal: false, frequency: null })
      return { reading: null, jump: false }
    }
    scratch ??= new Float32Array(samples.length)
    const previous = recent.length >= MIN_CONFIRM_READINGS ? median(recent) : undefined
    const { reading, signal } = inspectWindow(
      samples,
      sampleRate,
      previous,
      scratch,
      noise,
    )
    const jump = reading !== null && !isStableJump(reading.frequency, recent)
    // The display can confirm a clear pair sooner than the v2 pitch milestone.
    observe?.({
      kind: 'frame',
      signal,
      frequency:
        reading && !jump && recent.length + 1 >= MIN_CONFIRM_READINGS
          ? reading.frequency
          : null,
    })
    return { reading, jump }
  }
}

export function createMicWindowHandler(
  isActive: () => boolean,
  recent: number[],
  setState: Dispatch<SetStateAction<PitchState>>,
  observe?: MicObserver,
): (samples: Float32Array, sampleRate: number) => void {
  let lastClear: number | null = null
  let jumped = false
  const read = sessionReader(recent, observe)
  const drop = (): void => {
    recent.length = 0
    lastClear = null
    jumped = false
    blankPitch(setState)
  }
  return (samples, sampleRate) => {
    if (!isActive()) return
    const { reading, jump } = read(samples, sampleRate)
    if (!reading) {
      drop()
      return
    }
    const prior = lastClear
    lastClear = clearReading(jump, recent.length, reading, samples, sampleRate)
      ? reading.frequency
      : null
    const seed = confirmedPair(prior, lastClear)
    if (jump) {
      if (!jumped) {
        jumped = true
        return
      }
      if (seed === null || !replacesPitch(recent, seed)) {
        drop()
        return
      }
      recent.splice(0, recent.length, seed)
    }
    jumped = false
    publishReading(recent, reading, seed !== null, setState)
  }
}

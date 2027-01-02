import type { Dispatch, SetStateAction } from 'react'

import { createInputAdvice, type InputAdvice } from './inputAdvice'
import { partialPower, similarity } from './pitchCorrelation'
import { isPitchDetectionSuppressed } from './pitchGate'
import {
  createNoiseFloor,
  inspectWindow,
  frequencyJumpCents,
  removeDc,
  type PitchReading,
} from './pitchDetector'
import { clearPublishedPitch, type MicObserver, type PitchState } from './pitchState'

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

function blankPitch(
  setState: Dispatch<SetStateAction<PitchState>>,
  advice?: InputAdvice,
): void {
  setState((prev) => clearPublishedPitch(prev, advice))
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
    advice: undefined,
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

// Two strings or a motor and a string can share a longer period than either
// source. Check for a shared partial before doing any spectral work.
function sharedPartial(hz: number, prior: number): boolean {
  if (hz >= prior || frequencyJumpCents(hz, prior) <= MAX_JUMP_CENTS) return false
  return [1, 3, 5].some((n) => {
    const m = Math.round((n * prior) / hz)
    return m <= 12 && frequencyJumpCents(m * hz, prior * n) <= 35
  })
}

function mainsPresent(samples: Float32Array, hz: number, rate: number) {
  // One analysis bin around a mains frequency is hard to separate by pitch.
  return [50, 60].some(
    (f) =>
      Math.abs(f - Math.round(f / hz) * hz) < rate / samples.length &&
      partialPower(samples, rate / f, 1) > 0.03,
  )
}

function ringingOverlap(
  hz: number,
  prior: number,
  samples: Float32Array,
  rate: number,
): boolean {
  if (!sharedPartial(hz, prior)) return false
  const centered = removeDc(samples)
  // An independent third partial distinguishes nearby weak-root bass strings.
  if (hz > prior / 2 && partialPower(centered, rate / hz, 3) > 0.05) return false
  const root = partialPower(centered, rate / hz, 1)
  const mains = mainsPresent(centered, hz, rate)
  // Do not block a real octave change just because its root is quiet.
  if (frequencyJumpCents(2 * hz, prior) <= 35)
    return mains && root < 0.03 && partialPower(centered, rate / prior, 2) > 0.1
  return (
    root < 0.005 ||
    (mains && [1, 2, 3].some((n) => partialPower(centered, rate / prior, n) > 0.01))
  )
}

function createOverlapGuard() {
  let prior = 0
  let remaining = 0
  const reset = () => {
    remaining = 0
  }
  const filter = (
    frame: ReturnType<typeof inspectWindow>,
    samples: Float32Array,
    rate: number,
    previous: number | undefined,
    jumped: boolean,
  ) => {
    if (previous !== undefined) {
      prior = previous
      // About half a second to reacquire after two mixed attacks.
      remaining = 7
    }
    if (!frame.audible) reset()
    const { reading } = frame
    if (!remaining) return reading
    remaining -= 1
    // Preserve the first held jump. Only veto misleading reacquisition.
    if (previous !== undefined && !jumped) return reading
    return reading && ringingOverlap(reading.frequency, prior, samples, rate)
      ? null
      : reading
  }
  return { filter, reset }
}

function sessionReader(recent: number[], observe?: MicObserver) {
  let scratch: Float32Array | undefined
  const overlap = createOverlapGuard()
  const noise = createNoiseFloor()
  const monitor = createInputAdvice()
  return (
    samples: Float32Array,
    sampleRate: number,
    jumped: boolean,
    concertPitchHz?: number,
  ) => {
    if (isPitchDetectionSuppressed()) {
      noise.reset()
      overlap.reset()
      observe?.({ kind: 'frame', signal: false, frequency: null })
      return { reading: null, jump: false, advice: monitor.finish() }
    }
    scratch ??= new Float32Array(samples.length)
    const previous = recent.length >= MIN_CONFIRM_READINGS ? median(recent) : undefined
    const frame = inspectWindow(samples, sampleRate, {
      previousHz: previous,
      scratch,
      noise,
      onRejected: monitor.rejected,
      concertPitchHz,
    })
    const reading = overlap.filter(frame, samples, sampleRate, previous, jumped)
    const jump = reading !== null && !isStableJump(reading.frequency, recent)
    // The display can confirm a clear pair sooner than the v2 pitch milestone.
    observe?.({
      kind: 'frame',
      signal: frame.signal,
      frequency:
        reading && !jump && recent.length + 1 >= MIN_CONFIRM_READINGS
          ? reading.frequency
          : null,
    })
    return { reading, jump, advice: monitor.finish() }
  }
}

export function createMicWindowHandler(
  isActive: () => boolean,
  recent: number[],
  setState: Dispatch<SetStateAction<PitchState>>,
  observe?: MicObserver,
): (samples: Float32Array, sampleRate: number, concertPitchHz?: number) => void {
  let lastClear: number | null = null
  let jumped = false
  const read = sessionReader(recent, observe)
  const drop = (advice?: InputAdvice): void => {
    recent.length = 0
    lastClear = null
    jumped = false
    blankPitch(setState, advice)
  }
  return (samples, sampleRate, concertPitchHz) => {
    if (!isActive()) return
    const { reading, jump, advice } = read(samples, sampleRate, jumped, concertPitchHz)
    if (!reading) {
      drop(advice)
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

import type { Dispatch, SetStateAction } from 'react'

import { isPitchDetectionSuppressed } from './pitchGate'
import { inspectWindow, frequencyJumpCents, type PitchReading } from './pitchDetector'
import type { MicObserver, PitchState } from './pitchState'

const MEDIAN_WINDOW = 5

const MIN_CONFIRM_READINGS = 3
const MAX_JUMP_CENTS = 150
const MAX_OUTLIERS = 2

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
  setState((prev) => ({
    ...prev,
    frequency: null,
    clarity: null,
    readingId: (prev.readingId ?? 0) + 1,
  }))
}

function publishReading(
  recent: number[],
  reading: PitchReading,
  setState: Dispatch<SetStateAction<PitchState>>,
): void {
  recent.push(reading.frequency)
  while (recent.length > MEDIAN_WINDOW) {
    recent.shift()
  }
  if (recent.length < MIN_CONFIRM_READINGS) {
    blankPitch(setState)
    return
  }
  setState((prev) => ({
    ...prev,
    frequency: median(recent),
    clarity: reading.clarity,
    readingId: (prev.readingId ?? 0) + 1,
  }))
}

export function createMicWindowHandler(
  isActive: () => boolean,
  recent: number[],
  setState: Dispatch<SetStateAction<PitchState>>,
  observe: MicObserver = () => undefined,
): (samples: Float32Array, sampleRate: number) => void {
  let outliers = 0
  const drop = (): void => {
    recent.length = 0
    outliers = 0
    blankPitch(setState)
  }
  return (samples, sampleRate) => {
    if (!isActive()) {
      return
    }
    if (isPitchDetectionSuppressed()) {
      observe({ kind: 'frame', signal: false, frequency: null })
      drop()
      return
    }
    const previous = recent.length >= MIN_CONFIRM_READINGS ? median(recent) : undefined
    const { reading, signal } = inspectWindow(samples, sampleRate, previous)
    const accepted = reading !== null && isStableJump(reading.frequency, recent)
    // Observe the current measurement once, even if React batches UI updates.
    observe({
      kind: 'frame',
      signal,
      frequency:
        accepted && recent.length + 1 >= MIN_CONFIRM_READINGS ? reading.frequency : null,
    })
    if (!accepted) {
      outliers += 1
      if (!reading || outliers >= MAX_OUTLIERS) drop()
      return
    }
    outliers = 0
    publishReading(recent, reading, setState)
  }
}

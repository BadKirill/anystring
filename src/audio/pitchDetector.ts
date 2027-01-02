import { PitchDetector } from 'pitchy'

import {
  atStandardPitch,
  MAX_OCTAVE,
  MIN_OCTAVE,
  midiToFrequency,
  pitchToMidi,
} from '../core/music'

export interface PitchReading {
  frequency: number
  clarity: number
}

// Include the flat side of C0 and sharp side of B6 up to the nearest-note boundaries.
const MIN_FREQUENCY_HZ = midiToFrequency(
  pitchToMidi({ note: 'C', octave: MIN_OCTAVE }) - 0.5,
)
const MAX_FREQUENCY_HZ = midiToFrequency(
  pitchToMidi({ note: 'B', octave: MAX_OCTAVE }) + 0.5,
)

const MIN_RMS_DEFAULT = 0.005
const MIN_RMS_BELOW_90_HZ = 0.008
const MIN_RMS_BELOW_55_HZ = 0.006

const detectors = new Map<number, PitchDetector<Float32Array>>()

function detectorFor(windowSize: number): PitchDetector<Float32Array> {
  let detector = detectors.get(windowSize)
  if (!detector) {
    detector = PitchDetector.forFloat32Array(windowSize)
    detectors.set(windowSize, detector)
  }
  return detector
}

export function signalRms(samples: Float32Array): number {
  let sum = 0
  for (const sample of samples) {
    sum += sample * sample
  }
  return Math.sqrt(sum / samples.length)
}

export function removeDc(samples: Float32Array): Float32Array {
  let sum = 0
  for (const sample of samples) {
    sum += sample
  }
  const mean = sum / samples.length
  if (mean === 0) {
    return samples
  }
  const out = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i]
    out[i] = sample === undefined ? 0 : sample - mean
  }
  return out
}

export function minClarityFor(frequency: number): number {
  if (frequency < 60) {
    return 0.88
  }
  if (frequency < 100) {
    return 0.88
  }
  return 0.9
}

export function minRmsFor(frequency: number): number {
  if (frequency < 55) {
    return MIN_RMS_BELOW_55_HZ
  }
  if (frequency < 90) {
    return MIN_RMS_BELOW_90_HZ
  }
  return MIN_RMS_DEFAULT
}

export function inspectWindow(
  samples: Float32Array,
  sampleRate: number,
  concertPitchHz?: number,
): { signal: boolean; reading: PitchReading | null } {
  const rms = signalRms(samples)

  if (rms < MIN_RMS_DEFAULT) {
    return { signal: false, reading: null }
  }
  const centered = removeDc(samples)
  const [frequency, clarity] = detectorFor(centered.length).findPitch(
    centered,
    sampleRate,
  )
  const targetHz = atStandardPitch(frequency, concertPitchHz)
  const usable =
    clarity >= minClarityFor(frequency) &&
    rms >= minRmsFor(frequency) &&
    targetHz >= MIN_FREQUENCY_HZ &&
    targetHz < MAX_FREQUENCY_HZ
  // Reject DC as activity without altering the tuner's existing pitch gates.
  return {
    signal: signalRms(centered) >= MIN_RMS_DEFAULT,
    reading: usable ? { frequency, clarity } : null,
  }
}

export function detectPitch(
  samples: Float32Array,
  sampleRate: number,
): PitchReading | null {
  return inspectWindow(samples, sampleRate).reading
}

export function frequencyJumpCents(fromHz: number, toHz: number): number {
  return Math.abs(1200 * Math.log2(toHz / fromHz))
}

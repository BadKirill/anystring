import { PitchDetector } from 'pitchy'

import { MAX_OCTAVE, MIN_OCTAVE, midiToFrequency, pitchToMidi } from '../core/music'
import { refineShortPeriod, similarity } from './pitchCorrelation'

export interface PitchReading {
  frequency: number
  clarity: number
}

// Include the flat side of C0 and sharp side of B8 up to the nearest-note boundaries.
const MIN_FREQUENCY_HZ = midiToFrequency(
  pitchToMidi({ note: 'C', octave: MIN_OCTAVE }) - 0.5,
)
const MAX_FREQUENCY_HZ = midiToFrequency(
  pitchToMidi({ note: 'B', octave: MAX_OCTAVE }) + 0.5,
)

// About −66 dBFS for a periodic string. Quiet low tones need harmonic
// evidence to fall below the stricter thresholds for rumble and mains hum.
const MIN_RMS = 0.0005
const MIN_RMS_THROUGH_125_HZ = 0.005
const MIN_RMS_BELOW_90_HZ = 0.008
const MIN_RMS_BELOW_55_HZ = 0.006

const SHORT_PERIOD_HZ = 1000
const MIN_RETRY_CLARITY = 0.65
const SMOOTHING_SAMPLES = 5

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
  return samples.map((sample) => sample - mean)
}

export function minClarityFor(frequency: number): number {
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
  return frequency <= 125 ? MIN_RMS_THROUGH_125_HZ : MIN_RMS
}

function recoverFundamental(
  samples: Float32Array,
  sampleRate: number,
  reading: PitchReading,
): PitchReading {
  const { frequency, clarity } = reading
  if (frequency < 2 * MIN_FREQUENCY_HZ || frequency > SHORT_PERIOD_HZ) return reading
  // A strong second harmonic can be the first plausible peak. Only prefer a
  // longer period when successive cycles repeat substantially better there.
  const longer = similarity(samples, Math.round((2 * sampleRate) / frequency))
  return longer > clarity + 0.015
    ? { frequency: frequency / 2, clarity: longer }
    : reading
}

function hasEvenHarmonics(
  samples: Float32Array,
  sampleRate: number,
  frequency: number,
): boolean {
  // For a pure hum, half a cycle inverts the signal. Comparing with the
  // full-cycle score keeps uncorrelated noise from counting as a partial.
  const half = similarity(samples, Math.round(sampleRate / (2 * frequency)))
  return half + similarity(samples, Math.round(sampleRate / frequency)) > 0.03
}

function smooth(samples: Float32Array): Float32Array {
  let sum = 0
  return samples.map((sample, i) => {
    sum += sample - (samples[i - SMOOTHING_SAMPLES] ?? 0)
    return sum / SMOOTHING_SAMPLES
  })
}

function findReading(samples: Float32Array, sampleRate: number): PitchReading {
  const detector = detectorFor(samples.length)
  const [frequency, clarity] = detector.findPitch(samples, sampleRate)
  if (frequency > SHORT_PERIOD_HZ && clarity >= minClarityFor(frequency)) {
    const period = refineShortPeriod(samples, sampleRate / frequency)
    return { frequency: sampleRate / period, clarity }
  }
  // Retry only plausible low notes. A short moving average suppresses hiss.
  // The retry must agree within half a semitone and pass the usual gate.
  if (
    clarity >= MIN_RETRY_CLARITY &&
    clarity < minClarityFor(frequency) &&
    frequency <= SHORT_PERIOD_HZ
  ) {
    const filtered = smooth(samples)
    const [filteredHz, filteredClarity] = detector.findPitch(filtered, sampleRate)
    if (frequencyJumpCents(frequency, filteredHz) < 50) {
      return recoverFundamental(filtered, sampleRate, {
        frequency: filteredHz,
        clarity: filteredClarity,
      })
    }
  }
  return recoverFundamental(samples, sampleRate, { frequency, clarity })
}

function usableInput(rms: number, sampleRate: number): boolean {
  return (
    Number.isFinite(rms) &&
    rms >= MIN_RMS &&
    Number.isFinite(sampleRate) &&
    sampleRate > 0
  )
}

export function detectPitch(
  samples: Float32Array,
  sampleRate: number,
): PitchReading | null {
  return inspectWindow(samples, sampleRate).reading
}

// Keep the v2 activity threshold independent of the tuner's sensitivity.
const ATTEMPT_SIGNAL_RMS = 0.005

export function inspectWindow(
  samples: Float32Array,
  sampleRate: number,
): { signal: boolean; reading: PitchReading | null } {
  const centered = removeDc(samples)
  const rms = signalRms(centered)
  return {
    signal: rms >= ATTEMPT_SIGNAL_RMS,
    reading: readCentered(centered, rms, sampleRate),
  }
}

function readCentered(
  centered: Float32Array,
  rms: number,
  sampleRate: number,
): PitchReading | null {
  if (!usableInput(rms, sampleRate)) return null
  // Near Nyquist consecutive samples alternate sign. Such tones can fold
  // down into the picker as spurious subharmonics of the input.
  if (similarity(centered, 1) < -0.8) return null
  const reading = findReading(centered, sampleRate)
  const { frequency, clarity } = reading
  if (
    clarity < minClarityFor(frequency) ||
    frequency < MIN_FREQUENCY_HZ ||
    frequency >= MAX_FREQUENCY_HZ
  ) {
    return null
  }
  if (rms < minRmsFor(frequency) && !hasEvenHarmonics(centered, sampleRate, frequency)) {
    return null
  }
  return reading
}

export function frequencyJumpCents(fromHz: number, toHz: number): number {
  return Math.abs(1200 * Math.log2(toHz / fromHz))
}

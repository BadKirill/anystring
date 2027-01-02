import { PitchDetector } from 'pitchy'

import {
  atStandardPitch,
  MAX_OCTAVE,
  MIN_OCTAVE,
  midiToFrequency,
  pitchToMidi,
} from '../core/music'
import { partialPower, refineShortPeriod, similarity } from './pitchCorrelation'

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
export const MIN_RMS = 0.0005
const QUIET_LIMIT = MIN_RMS / 4
const NOISE_MARGIN = 4
const NOISE_WINDOWS = 5
const MIN_RMS_THROUGH_125_HZ = 0.005
const MIN_RMS_BELOW_90_HZ = 0.008
const MIN_RMS_BELOW_55_HZ = 0.006

const SHORT_PERIOD_HZ = 1000
const MIN_RETRY_CLARITY = 0.5
const WIDE_SMOOTHING = 12
const HUM_BAND_HZ = 125
const MIN_ODD_POWER = 0.005
const OCTAVE_GAIN = 0.015
const DECAY_PARTIAL_POWER = 0.0006
const COHERENT_ODD_POWER = 0.001
const MIN_DECAY_SIMILARITY = 0.94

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
  const { length } = samples
  let sum = 0
  for (let i = 0; i < length; i += 1) {
    const sample = samples[i] ?? 0
    sum += sample * sample
  }
  return Math.sqrt(sum / length)
}

export function removeDc(samples: Float32Array, scratch?: Float32Array): Float32Array {
  const { length } = samples
  let sum = 0
  for (let i = 0; i < length; i += 1) {
    sum += samples[i] ?? 0
  }
  const mean = sum / length
  if (mean === 0) {
    return samples
  }
  // The original half-window is still needed for independent confirmation.
  const centered =
    scratch?.length === length && scratch.buffer !== samples.buffer
      ? scratch
      : new Float32Array(length)
  for (let i = 0; i < length; i += 1) {
    centered[i] = (samples[i] ?? 0) - mean
  }
  return centered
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
  return frequency <= HUM_BAND_HZ ? MIN_RMS_THROUGH_125_HZ : MIN_RMS
}

// The even partials are shared by two octave candidates. Only odd partials
// provide direct evidence for the lower note.
function hasOddPartial(samples: Float32Array, period: number, floor: number): boolean {
  return [1, 3, 5, 7].some((n) => partialPower(samples, period, n) > floor)
}

function nearOctaveAbove(frequency: number, previousHz?: number): boolean {
  return previousHz !== undefined && frequencyJumpCents(previousHz * 2, frequency) < 50
}

// At least nine full cycles of the lower candidate and a prominent second
// partial are needed to resolve its weaker odd harmonics. With less data,
// nearby resonances bleed into the same frequency bin.
function oddPartialFloor(
  samples: Float32Array,
  period: number,
  clarity: number,
  longer: number,
): number | null {
  const coherent =
    samples.length >= 18 * period &&
    (clarity >= 0.97 || samples.length >= 40 * period) &&
    longer >= 0.98 &&
    longer > clarity + 0.003 &&
    partialPower(samples, 2 * period, 2) > 0.1
  if (coherent) return COHERENT_ODD_POWER
  return longer > clarity + OCTAVE_GAIN ? MIN_ODD_POWER : null
}

// At a dominant second partial, the short-lag peak is displaced by the
// weaker fundamental. Interpolate the actual long-lag peak before publishing.
function correctedPeriod(samples: Float32Array, lag: number, peak: number) {
  const radius = Math.max(1, Math.round(lag / 150))
  const left = similarity(samples, lag - radius)
  const right = similarity(samples, lag + radius)
  const curvature = 2 * peak - left - right
  const shift = (right - left) / (2 * curvature)
  return curvature > 0 && Math.abs(shift) <= 1 ? lag + radius * shift : lag
}

// An unrelated resonance can make every second cycle look similar.
// Compare a second pair of cycles before moving a new note down an octave.
function supportedOctave(samples: Float32Array, period: number, floor: number | null) {
  return (
    floor !== null &&
    hasOddPartial(samples, 2 * period, floor) &&
    similarity(samples, Math.round(4 * period)) >
      similarity(samples, Math.round(3 * period))
  )
}

// The long-period fit is reliable on a nearly sinusoidal second partial.
// Keep the existing estimate if the upper partials carry their own peaks.
function dominantSecond(samples: Float32Array, period: number) {
  return (
    partialPower(samples, period, 2) > 0.9 &&
    partialPower(samples, period, 4) + partialPower(samples, period, 6) < 0.0002
  )
}

function recoverFundamental(
  samples: Float32Array,
  sampleRate: number,
  reading: PitchReading,
  previousHz?: number,
): PitchReading {
  const { frequency, clarity } = reading
  if (frequency < 2 * MIN_FREQUENCY_HZ || frequency > SHORT_PERIOD_HZ) return reading
  const period = sampleRate / frequency
  const longer = similarity(samples, Math.round(2 * period))
  if (longer < minClarityFor(frequency / 2)) return reading

  // A confirmed pluck can lose its fundamental during decay. Require some
  // remaining energy at an odd partial, even with a matching history.
  const sustained =
    nearOctaveAbove(frequency, previousHz) &&
    hasOddPartial(samples, 2 * period, DECAY_PARTIAL_POWER)
  const floor = oddPartialFloor(samples, period, clarity, longer)
  const correction = supportedOctave(samples, period, floor)
  if (!sustained && !correction) return reading
  const adjusted = longer >= 0.995 && dominantSecond(samples, 2 * period)
  const root = adjusted
    ? sampleRate / correctedPeriod(samples, Math.round(2 * period), longer)
    : frequency / 2
  return { frequency: root, clarity: longer }
}

function hasEvenHarmonics(
  samples: Float32Array,
  sampleRate: number,
  frequency: number,
): boolean {
  // A pure hum inverts after half a cycle. A soft pizzicato may have just
  // one weak, coherent second partial below the broadband noise floor.
  const period = sampleRate / frequency
  // At 16 samples per period the worst half-sample rounding error on a pure
  // sine adds only 1 - cos(π/16) ≈ 0.019. Shorter periods need a real partial.
  if (period >= 16) {
    const half = similarity(samples, Math.round(period / 2))
    if (half + similarity(samples, Math.round(period)) > 0.03) return true
  }
  return partialPower(samples, period, 2) > 0.001
}

function smooth(samples: Float32Array, width: number): Float32Array {
  let sum = 0
  const filtered = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i += 1) {
    sum += (samples[i] ?? 0) - (samples[i - width] ?? 0)
    filtered[i] = sum / width
  }
  return filtered
}

function readWindow(samples: Float32Array, sampleRate: number): PitchReading {
  const [frequency, clarity] = detectorFor(samples.length).findPitch(samples, sampleRate)
  return { frequency, clarity }
}

function isBassCandidate(
  samples: Float32Array,
  rate: number,
  { frequency, clarity }: PitchReading,
): boolean {
  if (frequency < MIN_FREQUENCY_HZ || frequency > HUM_BAND_HZ) return false
  if (clarity < 0.96) return true
  // Rumble near half the string frequency can make a subharmonic appear
  // periodic. Retry only with a dominant second and no coherent odd partial.
  const period = rate / frequency
  return (
    partialPower(samples, period, 2) > 0.5 &&
    !hasOddPartial(samples, period, MIN_ODD_POWER)
  )
}

// Fans can have a strong mains component and a separate rotor series.
// Require off-harmonic energy, so a bass string at 50 or 60 Hz still works.
function motorSidebands(samples: Float32Array, rate: number, frequency: number): boolean {
  if (Math.min(Math.abs(frequency - 50), Math.abs(frequency - 60)) > 0.5) return false
  const period = rate / frequency
  const sidebands =
    partialPower(samples, period * 3, 2) + partialPower(samples, period * 3, 4)
  return sidebands > 0.003 && sidebands > partialPower(samples, period, 3)
}

function bandLimit(
  samples: Float32Array,
  rate: number,
  width: number,
  cutoffHz: number,
): Float32Array {
  const alpha = (2 * Math.PI * cutoffHz) / rate
  let low = 0
  const filtered = smooth(samples, width)
  for (let i = 0; i < filtered.length; i += 1) {
    const sample = filtered[i] ?? 0
    low += alpha * (sample - low)
    filtered[i] = sample - low
  }
  return filtered
}

// Follow a fading fundamental only while the unfiltered estimate and a
// majority of the original signal power still support the confirmed note.
function decayRetry(
  samples: Float32Array,
  rate: number,
  raw: PitchReading,
  previous?: number,
): PitchReading | null {
  if (previous === undefined || raw.frequency <= HUM_BAND_HZ || raw.clarity < 0.8)
    return null
  if (frequencyJumpCents(previous, raw.frequency) > 15) return null
  const period = rate / raw.frequency
  if (partialPower(samples, period, 1) < 0.5) return null
  const filtered = bandLimit(samples, rate, Math.round(period / 2), raw.frequency)
  const retry = readWindow(filtered, rate)
  return retry.clarity >= minClarityFor(retry.frequency) &&
    frequencyJumpCents(previous, retry.frequency) <= 15
    ? retry
    : null
}

function bassRetry(
  samples: Float32Array,
  sampleRate: number,
  raw: PitchReading,
): PitchReading | null {
  const { frequency, clarity } = raw
  if (!isBassCandidate(samples, sampleRate, raw)) return null
  // Recheck an uncertain, weak fundamental using the upper partials.
  // Filtering a prominent fundamental risks losing the lower octave.
  const period = sampleRate / frequency
  if (partialPower(samples, period, 1) >= 0.1) return null
  const filtered = bandLimit(
    samples,
    sampleRate,
    WIDE_SMOOTHING,
    Math.max(100, 2 * frequency),
  )
  const retry = readWindow(filtered, sampleRate)
  if (retry.clarity < minClarityFor(retry.frequency)) return null
  const agrees = frequencyJumpCents(retry.frequency, frequency) < 50
  const higher = nearOctaveAbove(retry.frequency, frequency)
  if (!agrees && !higher) return null
  if (retry.clarity > clarity) return retry
  return higher && !hasOddPartial(samples, period, MIN_ODD_POWER) ? retry : null
}

function findReading(
  samples: Float32Array,
  sampleRate: number,
  previousHz?: number,
): PitchReading {
  const raw = readWindow(samples, sampleRate)
  const { frequency, clarity } = raw
  if (clarity < MIN_RETRY_CLARITY) return raw
  if (frequency > SHORT_PERIOD_HZ && clarity >= minClarityFor(frequency)) {
    const period = refineShortPeriod(samples, sampleRate / frequency)
    return { frequency: sampleRate / period, clarity }
  }
  if (frequency > SHORT_PERIOD_HZ) return raw
  const bass = bassRetry(samples, sampleRate, raw)
  if (bass) {
    return nearOctaveAbove(bass.frequency, previousHz)
      ? recoverFundamental(samples, sampleRate, bass, previousHz)
      : bass
  }
  // A short, noisy attack may only leave three usable windows. Try stronger
  // smoothing for weak candidates and keep the final clarity gate unchanged.
  if (clarity >= minClarityFor(frequency)) {
    return recoverFundamental(samples, sampleRate, raw, previousHz)
  }
  return retryWeak(samples, sampleRate, raw, previousHz)
}

function retryWeak(
  samples: Float32Array,
  sampleRate: number,
  raw: PitchReading,
  previousHz?: number,
): PitchReading {
  const { frequency, clarity } = raw
  const decay = decayRetry(samples, sampleRate, raw, previousHz)
  if (decay) return decay
  const filtered = smooth(samples, clarity < 0.65 ? WIDE_SMOOTHING : 5)
  const retry = readWindow(filtered, sampleRate)
  if (frequencyJumpCents(frequency, retry.frequency) < 50) {
    return recoverFundamental(filtered, sampleRate, retry, previousHz)
  }
  return recoverFundamental(samples, sampleRate, raw, previousHz)
}

// Permit up to 12 dB more sensitivity only when the window also clears
// the median of five recent rejected windows by at least 12 dB.
export function createNoiseFloor() {
  const levels: number[] = []
  let learned = MIN_RMS
  const reset = () => {
    levels.length = 0
    learned = MIN_RMS
  }
  const observe = (rms: number) => {
    levels.push(rms)
    if (levels.length > NOISE_WINDOWS) levels.shift()
    if (levels.length < NOISE_WINDOWS) return
    const median =
      [...levels].sort((a, b) => a - b)[Math.floor(NOISE_WINDOWS / 2)] ?? MIN_RMS
    learned = Math.max(QUIET_LIMIT, Math.min(MIN_RMS, NOISE_MARGIN * median))
  }
  // Before calibration, only an already confirmed string can clear the quiet floor.
  const minimum = (following = false) =>
    following && levels.length < NOISE_WINDOWS ? QUIET_LIMIT : learned
  return { observe, reset, minimum }
}

function usableInput(rms: number, sampleRate: number): boolean {
  return Number.isFinite(rms) && rms > 0 && Number.isFinite(sampleRate) && sampleRate > 0
}

export function detectPitch(
  ...input: Parameters<typeof inspectWindow>
): PitchReading | null {
  return inspectWindow(...input).reading
}

// Keep the v2 activity threshold independent of the tuner's sensitivity.
const ATTEMPT_SIGNAL_RMS = 0.005

interface WindowOptions {
  previousHz?: number
  scratch?: Float32Array
  noise?: ReturnType<typeof createNoiseFloor>
  onRejected?: (samples: Float32Array, rms: number) => void
  concertPitchHz?: number
}

function readAboveFloor(
  samples: Float32Array,
  rms: number,
  rate: number,
  { noise, previousHz, concertPitchHz }: WindowOptions,
): PitchReading | null {
  const gate = noise?.minimum(previousHz !== undefined) ?? MIN_RMS
  if (rms < gate) return null
  const reading = readCentered(samples, rms, rate, previousHz, concertPitchHz)
  if (!reading || !noise || rms >= noise.minimum()) return reading
  // A clear tail can be quieter than the startup threshold. Check the raw
  // samples, so an estimate from a filtered retry cannot sustain itself.
  return previousHz !== undefined &&
    frequencyJumpCents(previousHz, reading.frequency) <= 15 &&
    similarity(samples, Math.round(rate / reading.frequency)) >= MIN_DECAY_SIMILARITY
    ? reading
    : null
}

export function inspectWindow(
  samples: Float32Array,
  sampleRate: number,
  options: WindowOptions = {},
): { signal: boolean; audible: boolean; reading: PitchReading | null } {
  const { scratch, noise, onRejected } = options
  const centered = removeDc(samples, scratch)
  const rms = signalRms(centered)
  if (!usableInput(rms, sampleRate)) {
    noise?.reset()
    return { signal: false, audible: false, reading: null }
  }
  const reading = readAboveFloor(centered, rms, sampleRate, options)
  if (!reading) {
    noise?.observe(rms)
    onRejected?.(centered, rms)
  }
  return { signal: rms >= ATTEMPT_SIGNAL_RMS, audible: rms >= MIN_RMS, reading }
}

// Near mains harmonics retain the original floor even in a very quiet room.
function mainsHarmonic(frequency: number): boolean {
  return [50, 60].some(
    (hz) => Math.abs(frequency - hz * Math.round(frequency / hz)) <= 0.5,
  )
}

function readCentered(
  centered: Float32Array,
  rms: number,
  sampleRate: number,
  previousHz?: number,
  concertPitchHz?: number,
): PitchReading | null {
  // Near Nyquist consecutive samples alternate sign. Such tones can fold
  // down into the picker as spurious subharmonics of the input.
  if (similarity(centered, 1) < -0.8) return null
  const reading = findReading(centered, sampleRate, previousHz)
  const { frequency, clarity } = reading
  const targetHz = atStandardPitch(frequency, concertPitchHz)
  if (
    clarity < minClarityFor(frequency) ||
    targetHz < MIN_FREQUENCY_HZ ||
    targetHz >= MAX_FREQUENCY_HZ
  ) {
    return null
  }
  if (motorSidebands(centered, sampleRate, frequency)) return null
  if (rms < MIN_RMS && mainsHarmonic(frequency)) return null
  if (rms < minRmsFor(frequency) && !hasEvenHarmonics(centered, sampleRate, frequency)) {
    return null
  }
  return reading
}

export function frequencyJumpCents(fromHz: number, toHz: number): number {
  return Math.abs(1200 * Math.log2(toHz / fromHz))
}

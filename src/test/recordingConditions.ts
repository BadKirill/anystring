import { signalRms } from '../audio/pitchDetector'
import { SAMPLE_RATE } from './recording'

export interface Condition {
  db: number
  snr?: number
  emphasizeEven?: boolean
}

export function level(pcm: Float32Array, db: number): Float32Array {
  const scale = 10 ** (db / 20) / signalRms(pcm)
  return pcm.map((x) => x * scale)
}

export function noise(length: number, db: number): Float32Array {
  let seed = 0x51a7
  return level(
    Float32Array.from({ length }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 0x100000000 - 0.5
    }),
    db,
  )
}

export function condition(
  pcm: Float32Array,
  hz: number,
  scenario: Condition,
): Float32Array {
  // A half-period delay reinforces even partials and attenuates odd ones.
  const delay = Math.round(SAMPLE_RATE / (2 * hz))
  const source = scenario.emphasizeEven
    ? pcm.map((sample, i) => sample + 0.5 * (pcm[i - delay] ?? 0))
    : pcm
  const clean = level(source, scenario.db)
  if (scenario.snr === undefined) return clean
  const background = noise(clean.length, scenario.db - scenario.snr)
  return clean.map((x, i) => x + (background[i] ?? 0))
}

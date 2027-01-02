import { SAMPLE_RATE } from './recording'
import { level } from './recordingConditions'

export function roomMix(
  pcm: Float32Array,
  db: number,
  background?: Float32Array,
  snr = 15,
): Float32Array {
  const signal = level(pcm, db)
  if (!background) return signal
  const ambient = level(background, db - snr)
  return signal.map((x, i) => x + (ambient[i] ?? 0))
}

export function reflected(pcm: Float32Array): Float32Array {
  const taps = [
    [23, 0.35],
    [71, 0.18],
    [143, 0.09],
  ] as const
  const result = pcm.slice()
  for (const [ms, gain] of taps) {
    const delay = Math.round((ms * SAMPLE_RATE) / 1000)
    for (let i = delay; i < pcm.length; i += 1) {
      result[i] = (result[i] ?? 0) + gain * (pcm[i - delay] ?? 0)
    }
  }
  return result
}

// The preceding string keeps ringing under the new attack and is damped gradually.
export function transition(
  from: Float32Array,
  to: Float32Array,
  change: number,
): Float32Array {
  const a = roomMix(from, -24)
  const b = roomMix(to, -24)
  return Float32Array.from({ length: change + b.length }, (_, i) => {
    const elapsed = Math.max(0, (i - change) / SAMPLE_RATE)
    return (a[i] ?? 0) * Math.exp(-elapsed / 0.25) + (b[i - change] ?? 0)
  })
}

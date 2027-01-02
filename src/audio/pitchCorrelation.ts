// Treat the unobserved ends of a finite window as silence.
// Keep these boundary lookups separate from the hot loops below. Sharing
// the same access site slows correlation and harmonic power in V8.
function sampleAt(buffer: Float32Array, index: number): number {
  return buffer[index] ?? 0
}

// Compare the same normalized autocorrelation as McLeod at a specific lag.
export function similarity(samples: Float32Array, lag: number): number {
  let sum = 0
  let energy = 0
  for (let i = lag; i < samples.length; i += 1) {
    const a = samples[i] ?? 0
    const b = samples[i - lag] ?? 0
    sum += a * b
    energy += a * a + b * b
  }
  return energy > 0 ? (2 * sum) / energy : 0
}

// Near the top of the picker there are barely five samples per cycle.
// Interpolate the short-lag scores instead of resampling the audio buffer.
const RADIUS = 12

// A Hann-windowed sinc interpolates the correlation between adjacent lags.
// Autocorrelation is symmetric, so negative lags use their positive mirror.
function interpolated(scores: Float32Array, lag: number): number {
  if (Number.isInteger(lag)) return sampleAt(scores, lag)
  let value = 0
  for (let i = Math.floor(lag) - RADIUS + 1; i <= Math.floor(lag) + RADIUS; i += 1) {
    const x = Math.PI * (i - lag)
    const sinc = Math.sin(x) / x
    const window = 0.5 + 0.5 * Math.cos(x / RADIUS)
    value += sampleAt(scores, Math.abs(i)) * window * sinc
  }
  return value
}

function refinePeak(scores: Float32Array, lag: number) {
  let best = interpolated(scores, lag)
  // At B8 under A4 = 480 Hz, a thousandth of a sample spans more than 1 Hz.
  for (let step = 0.5; step > 0.00005; step /= 2) {
    const left = interpolated(scores, lag - step)
    const right = interpolated(scores, lag + step)
    if (Math.max(left, right) > best) {
      best = Math.max(left, right)
      lag += left > right ? -step : step
    }
  }
  return { lag, score: best }
}

export function refineShortPeriod(samples: Float32Array, period: number): number {
  // Search up to twice pitchy's period to include a weak fundamental.
  // A five-tap binomial filter attenuates folded upper partials near Nyquist.
  const limit = Math.ceil(2 * period)
  const filtered = samples.map(
    (v, i) =>
      (6 * v +
        4 * (sampleAt(samples, i - 1) + sampleAt(samples, i + 1)) +
        sampleAt(samples, i - 2) +
        sampleAt(samples, i + 2)) /
      16,
  )
  const scores = Float32Array.from({ length: limit + RADIUS + 2 }, (_, i) =>
    similarity(filtered, i),
  )
  let best = { lag: period, score: 0 }
  for (let lag = 2; lag <= limit; lag += 1) {
    const score = sampleAt(scores, lag)
    if (
      score < 0.4 ||
      score < sampleAt(scores, lag - 1) ||
      score < sampleAt(scores, lag + 1)
    ) {
      continue
    }
    const peak = refinePeak(scores, lag)
    if (peak.score > best.score + 0.015) best = peak
  }
  return best.score >= 0.9 ? best.lag : period
}

// Goertzel measures one partial without building a spectrum. Use whole
// fundamental cycles so a pure low tone cannot leak into its second partial.
export function partialPower(
  samples: Float32Array,
  period: number,
  harmonic: number,
): number {
  const length = Math.round(Math.floor(samples.length / period) * period)
  const coefficient = 2 * Math.cos((2 * Math.PI * harmonic) / period)
  let previous = 0
  let older = 0
  let energy = 0
  for (let i = 0; i < length; i += 1) {
    const sample = samples[i] ?? 0
    const next = sample + coefficient * previous - older
    older = previous
    previous = next
    energy += sample * sample
  }
  const power = previous * previous + older * older - coefficient * previous * older
  return energy > 0 ? (2 * power) / (length * energy) : 0
}

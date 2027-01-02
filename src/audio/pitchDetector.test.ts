import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { centsBetween, pitchToMidi, MAX_OCTAVE } from '../core/music'
import {
  detectPitch,
  inspectWindow,
  frequencyJumpCents,
  minClarityFor,
  minRmsFor,
  removeDc,
  signalRms,
} from './pitchDetector'

const SAMPLE_RATE = 48000
const WINDOW_SIZE = 8192

function pluckedTone(
  frequency: number,
  gain = 1,
  sampleRate = SAMPLE_RATE,
  fundamental = 1,
): Float32Array {
  const samples = new Float32Array(WINDOW_SIZE)
  for (let i = 0; i < WINDOW_SIZE; i += 1) {
    const t = i / sampleRate
    const envelope = Math.exp(-t * 1.5)
    samples[i] =
      gain *
      envelope *
      (fundamental * Math.sin(2 * Math.PI * frequency * t) +
        0.5 * Math.sin(2 * Math.PI * 2 * frequency * t) +
        0.25 * Math.sin(2 * Math.PI * 3 * frequency * t))
  }
  return samples
}

function quietNoise(level: number): Float32Array {
  const samples = new Float32Array(WINDOW_SIZE)
  for (let i = 0; i < WINDOW_SIZE; i += 1) {
    samples[i] = (Math.random() * 2 - 1) * level
  }
  return samples
}

function quietRumble(frequency: number, amplitude: number): Float32Array {
  const samples = new Float32Array(WINDOW_SIZE)
  for (let i = 0; i < WINDOW_SIZE; i += 1) {
    samples[i] = amplitude * Math.sin((2 * Math.PI * frequency * i) / SAMPLE_RATE)
  }
  return samples
}

function seedRandom(seed: number): void {
  let state = seed
  vi.spyOn(Math, 'random').mockImplementation(() => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x1_0000_0000
  })
}

describe('detectPitch', () => {
  beforeEach(() => {
    seedRandom(0xc0ffee)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('detects low bass F1 (~43.65 Hz, Demiurge low string)', () => {
    const reading = detectPitch(pluckedTone(43.65), SAMPLE_RATE)
    expect(reading).not.toBeNull()
    expect(reading?.frequency).toBeCloseTo(43.65, 0)
  })

  it('detects a quieter F1 pluck that is still above the bass RMS floor', () => {
    const reading = detectPitch(pluckedTone(43.65, 0.03), SAMPLE_RATE)
    expect(reading).not.toBeNull()
    expect(reading?.frequency).toBeCloseTo(43.65, 0)
  })

  it('detects guitar low E2 (~82.41 Hz)', () => {
    const reading = detectPitch(pluckedTone(82.41), SAMPLE_RATE)
    expect(reading?.frequency).toBeCloseTo(82.41, 0)
  })

  it('detects A4 (440 Hz)', () => {
    const reading = detectPitch(pluckedTone(440), SAMPLE_RATE)
    expect(reading?.frequency).toBeCloseTo(440, 0)
  })

  const pickerBands = [44100, 48000].flatMap((sampleRate) =>
    Array.from({ length: 9 }, (_, octave) => ({ sampleRate, octave })),
  )

  it.each(pickerBands)(
    'EC-picker-band detects octave $octave at $sampleRate Hz within two cents',
    ({ sampleRate, octave }) => {
      const first = 12 * (octave + 1)
      for (let midi = first; midi < first + 12; midi += 1) {
        for (const offset of [-45, 0, 45]) {
          const hz = 440 * 2 ** ((midi - 69 + offset / 100) / 12)
          const reading = detectPitch(pluckedTone(hz, 0.4, sampleRate), sampleRate)
          const error = reading ? Math.abs(centsBetween(reading.frequency, hz)) : Infinity
          expect(error, `MIDI ${String(midi)}, ${String(offset)} cents`).toBeLessThan(2)
        }
      }
    },
  )

  it.each([44100, 48000])(
    'tracks low C0 and B0 under a stronger second harmonic at %i Hz',
    (sampleRate) => {
      for (const hz of [16.3516, 30.8677]) {
        const reading = detectPitch(pluckedTone(hz, 0.4, sampleRate, 0.2), sampleRate)
        expect(reading).not.toBeNull()
        expect(Math.abs(centsBetween(reading?.frequency ?? 0, hz))).toBeLessThan(2)
      }
    },
  )

  it('EC-band-low EC-band-high rejects the adjacent B−1 and C9', () => {
    expect(detectPitch(pluckedTone(15.434), SAMPLE_RATE)).toBeNull()
    expect(detectPitch(pluckedTone(8372), SAMPLE_RATE)).toBeNull()
  })

  it.each([44100, 48000])(
    'EC-high-partials tracks pure high tones at %i Hz without octave folding',
    (sampleRate) => {
      for (const hz of [
        2093, 3520, 5919.9, 6644.9, 7902, 8100, 8200, 8800, 10000, 19500, 21600,
      ]) {
        const pcm = Float32Array.from(
          { length: WINDOW_SIZE },
          (_, i) => 0.2 * Math.sin(0.86 + (2 * Math.PI * hz * i) / sampleRate),
        )
        const result = detectPitch(pcm, sampleRate)
        if (hz > 8100) expect(result, String(hz)).toBeNull()
        else
          expect(
            Math.abs(centsBetween(result?.frequency ?? 0, hz)),
            String(hz),
          ).toBeLessThan(2)
      }
    },
  )

  it('EC-attempt-signal tracks faint notes without lowering the activity threshold', () => {
    const faint = pluckedTone(110, 0.002)
    const frame = inspectWindow(faint, SAMPLE_RATE)
    expect(frame.signal).toBe(false)
    expect(frame.reading?.frequency).toBeCloseTo(110, 0)
    expect(inspectWindow(pluckedTone(110), SAMPLE_RATE).signal).toBe(true)
  })

  it('EC-quiet-pluck recognizes a faint decaying string down to bass B0', () => {
    for (const hz of [30.87, 41.2, 55, 82.41, 110, 329.63, 440]) {
      const reading = detectPitch(pluckedTone(hz, 0.002), SAMPLE_RATE)
      expect(reading?.frequency).toBeCloseTo(hz, 0)
    }
    expect(detectPitch(pluckedTone(110, 0.0001), SAMPLE_RATE)).toBeNull()
  })

  it('EC-biased-hum rejects quiet hum with and without a large DC offset', () => {
    for (const hz of [40, 50, 60, 100, 120]) {
      for (const bias of [0, 0.02]) {
        const hum = quietRumble(hz, 0.005).map((x) => x + bias)
        expect(detectPitch(hum, SAMPLE_RATE), String(hz)).toBeNull()
      }
    }
  })

  it('EC-biased-hum rejects noisy hum even on a filtered retry', () => {
    for (const hz of [40, 50, 60, 100, 120]) {
      const hiss = quietNoise(0.003)
      const hum = quietRumble(hz, 0.005).map((x, i) => x + 0.02 + (hiss[i] ?? 0))
      expect(detectPitch(hum, SAMPLE_RATE), String(hz)).toBeNull()
    }
  })

  it.each([44100, 48000])(
    'EC-octave-ambiguity keeps the fundamental with louder, phase-shifted partials at %i Hz',
    (rate) => {
      for (const hz of [
        41.2, 82.41, 110, 440, 1200, 2200, 3520, 4186, 5587.65, 7040, 7902,
      ]) {
        const pcm = Float32Array.from({ length: WINDOW_SIZE }, (_, i) => {
          const x = (2 * Math.PI * hz * i) / rate
          const third = hz < rate / 6 ? 0.2 * Math.sin(3 * x + 0.73) : 0
          return 0.2 * Math.sin(x + 0.3) + 0.4 * Math.sin(2 * x + 1.1) + third
        })
        const reading = detectPitch(pcm, rate)
        expect(
          Math.abs(centsBetween(reading?.frequency ?? 0, hz)),
          String(hz),
        ).toBeLessThan(2)
      }
    },
  )

  it('rejects invalid microphone samples and rates', () => {
    const pcm = pluckedTone(440)
    expect(detectPitch(pcm, Number.NaN)).toBeNull()
    expect(detectPitch(pcm, 0)).toBeNull()
    pcm[500] = Number.NaN
    expect(detectPitch(pcm, SAMPLE_RATE)).toBeNull()
  })

  it.each([44100, 48000])(
    'EC-resonance keeps a plucked A3 despite a weaker unrelated G2 resonance at %i Hz',
    (rate) => {
      const pcm = Float32Array.from({ length: WINDOW_SIZE }, (_, i) => {
        const angle = (2 * Math.PI * i) / rate
        return 0.3 * Math.sin(220 * angle) + 0.05 * Math.sin(98 * angle)
      })
      expect(detectPitch(pcm, rate)?.frequency).toBeCloseTo(220, 0)
    },
  )

  it.each([44100, 48000])(
    'EC-weak-root keeps a weak bass fundamental under a dominant second partial at %i Hz',
    (rate) => {
      for (const hz of [16.35, 20.6, 27.5, 30.87, 41.2, 49, 55, 65.4, 73.4, 82.41, 110]) {
        const pcm = Float32Array.from({ length: WINDOW_SIZE }, (_, i) => {
          const x = (2 * Math.PI * hz * i) / rate
          return (
            0.35 *
            (0.18 * Math.sin(x + 0.5) + Math.sin(2 * x)) *
            Math.exp((-2 * i) / rate)
          )
        })
        const result = detectPitch(pcm, rate)
        expect(
          Math.abs(centsBetween(result?.frequency ?? 0, hz)),
          String(hz),
        ).toBeLessThan(12)
      }
    },
  )

  it('rejects silence', () => {
    expect(detectPitch(new Float32Array(WINDOW_SIZE), SAMPLE_RATE)).toBeNull()
  })

  it('rejects white noise', () => {
    expect(detectPitch(quietNoise(1), SAMPLE_RATE)).toBeNull()
  })

  it('EC-bass-quiet publishes a low E that is quieter than the old 0.012 floor', () => {
    const quiet = pluckedTone(41.2, 0.015)
    const level = signalRms(quiet)
    expect(level).toBeGreaterThan(signalRms(quietRumble(40, 0.005)))
    expect(level).toBeLessThan(0.012)
    const reading = detectPitch(quiet, SAMPLE_RATE)
    expect(reading?.frequency).toBeCloseTo(41.2, 0)
  })

  it('EC-hum-rms rejects quiet WKWebView-like bass hum that pitchy finds with high clarity', () => {
    const hum = quietRumble(40, 0.005)
    expect(signalRms(hum)).toBeLessThan(minRmsFor(40))
    expect(detectPitch(hum, SAMPLE_RATE)).toBeNull()
  })

  it('rejects DC-biased silence', () => {
    const biased = new Float32Array(WINDOW_SIZE)
    biased.fill(0.01)
    expect(detectPitch(biased, SAMPLE_RATE)).toBeNull()
  })
})

describe('pitch gates', () => {
  it('EC-rms-floor keeps the low-bass floor above hum and below a quiet pluck', () => {
    const hum = signalRms(quietRumble(40, 0.005))
    expect(minRmsFor(41.2)).toBeGreaterThan(hum)
    expect(minRmsFor(41.2)).toBeLessThan(signalRms(pluckedTone(41.2, 0.015)))
    expect(minRmsFor(82)).toBeGreaterThan(minRmsFor(440))
  })

  it('EC-clarity keeps bass clarity strict enough to reject weak correlations', () => {
    expect(minClarityFor(43)).toBe(0.88)
    expect(minClarityFor(80)).toBe(0.88)
    expect(minClarityFor(120)).toBe(0.9)
  })

  it('EC-dc-scratch measures activity and pitch from the same centered window', () => {
    const samples = pluckedTone(110, 0.002).map((x) => x + 0.1)
    const scratch = new Float32Array(WINDOW_SIZE).fill(NaN)
    const frame = inspectWindow(samples, SAMPLE_RATE, { scratch })
    expect(frame.signal).toBe(false)
    expect(frame.reading?.frequency).toBeCloseTo(110, 0)
    expect(signalRms(scratch)).toBeCloseTo(signalRms(removeDc(samples)), 6)
  })

  it('EC-dc-scratch reuses only a separate matching buffer and preserves the raw window', () => {
    const samples = new Float32Array([1, 2, 3, 4])
    const scratch = new Float32Array(4).fill(NaN)
    expect(removeDc(samples, scratch)).toBe(scratch)
    expect(scratch).toEqual(new Float32Array([-1.5, -0.5, 0.5, 1.5]))
    expect(removeDc(new Float32Array(4).fill(4), scratch)).toEqual(new Float32Array(4))
    expect(removeDc(samples, scratch.subarray(0, 2))).toHaveLength(4)
    expect(removeDc(samples, samples.subarray(0))).toEqual(
      new Float32Array([-1.5, -0.5, 0.5, 1.5]),
    )
    expect(samples).toEqual(new Float32Array([1, 2, 3, 4]))
  })

  it('EC-dc removeDc centers a constant offset at zero', () => {
    const biased = new Float32Array([0.2, 0.2, 0.2, 0.2])
    const centered = removeDc(biased)
    expect(signalRms(centered)).toBeCloseTo(0, 5)
  })

  it('removeDc returns the same buffer when there is no DC offset', () => {
    const samples = new Float32Array([0.1, -0.1, 0.1, -0.1])
    expect(removeDc(samples)).toBe(samples)
  })

  it('measures an octave jump as 1200 cents', () => {
    expect(frequencyJumpCents(440, 880)).toBeCloseTo(1200, 6)
  })
})

it.each([44100, 48000])(
  'EC-concert-band keeps both calibrated edge notes in range at %i Hz and rejects the next semitone',
  (sampleRate) => {
    const last = pitchToMidi({ note: 'B', octave: MAX_OCTAVE })
    for (const [ref, note, outside] of [
      [400, 12, 11],
      [480, last, last + 1],
    ] as const) {
      const measure = (midi: number) => {
        const hz = ref * 2 ** ((midi - 69) / 12)
        return inspectWindow(pluckedTone(hz, 0.4, sampleRate), sampleRate, {
          concertPitchHz: ref,
        }).reading
      }
      expect(measure(note)?.frequency).toBeCloseTo(ref * 2 ** ((note - 69) / 12), 0)
      expect(measure(outside)).toBeNull()
    }
  },
)

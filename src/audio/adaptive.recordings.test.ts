import { expect, it, vi } from 'vitest'

import { midiToPitch } from '../core/music'
import { loadFixture, makePitchReader, measure, SAMPLE_RATE } from '../test/recording'
import { level, noise } from '../test/recordingConditions'
import { clips, suites } from '../test/recordingCorpus'
import { createNoiseFloor, detectPitch } from './pitchDetector'
import * as pitchGate from './pitchGate'

const HOP = 4096
const WINDOW = 8192
const QUIET = -94
const FAINT = -72
const PREFIX = 7 * HOP

function play(read: ReturnType<typeof makePitchReader>, pcm: Float32Array) {
  const frequencies: number[] = []
  for (let end = WINDOW; end <= pcm.length; end += HOP) {
    const { frequency } = read(pcm.subarray(end - WINDOW, end))
    if (frequency !== null) frequencies.push(frequency)
  }
  return frequencies
}

function harmonic(hz: number, rate: number, partial = 0.45) {
  const pcm = Float32Array.from({ length: 12 * HOP }, (_, i) => {
    const phase = (2 * Math.PI * hz * i) / rate
    return Math.sin(phase) + partial * Math.sin(2 * phase)
  })
  return level(pcm, FAINT)
}

function faintTake(name: string) {
  const wave = level(loadFixture(name + '.wav', 'recorded-strings'), FAINT)
  const bed = noise(PREFIX + wave.length, QUIET)
  return bed.map((v, i) => Math.round(32768 * (v + (wave[i - PREFIX] ?? 0))) / 32768)
}

const faintTakes = [
  ...clips.map(
    ([name, midi, hz]) =>
      [name, midi, hz, name.startsWith('bass') ? 'bass' : 'guitar'] as const,
  ),
  ...suites.flatMap(({ instrument, takes }) =>
    takes.map(
      ([name, midi, hz]) => [instrument + '-' + name, midi, hz, instrument] as const,
    ),
  ),
]

// Separate time budgets and floors prevent gains on one instrument
// from masking a regression on another. Total floors remain 34 and 323.
it.each([
  ['bass', 6, 5, 54],
  ['guitar', 6, 6, 46],
  ['ukulele', 4, 4, 23],
  ['violin', 6, 5, 42],
  ['viola', 4, 3, 34],
  ['cello', 6, 6, 65],
  ['double-bass', 6, 5, 59],
] as const)(
  'EC-faint-corpus tracks attenuated %s takes after a quiet lead-in',
  (instrument, size, minTracked, minCorrect) => {
    const takes = faintTakes.filter((take) => take[3] === instrument)
    expect(takes).toHaveLength(size)
    let tracked = 0
    let correct = 0
    let wrong = 0
    let windows = 0
    for (const [name, midi, hz] of takes) {
      const metrics = measure(
        faintTake(name),
        midiToPitch(midi),
        hz,
        (PREFIX * 1000) / SAMPLE_RATE,
        instrument,
      )
      tracked += Number(metrics.firstCorrectMs !== null)
      correct += metrics.correctWindows
      wrong += metrics.wrongNoteWindows
      windows +=
        metrics.noReadingWindows + metrics.correctWindows + metrics.wrongNoteWindows
    }
    console.log('[faint after quiet]', {
      instrument,
      takes: takes.length,
      tracked,
      correct,
      wrong,
      windows,
    })
    expect(wrong).toBe(0)
    expect(windows).toBe(22 * size)
    expect(tracked).toBeGreaterThanOrEqual(minTracked)
    expect(correct).toBeGreaterThanOrEqual(minCorrect)
  },
)

it.each([44100, 48000])(
  'EC-noise-change follows quiet, loud and quiet input at %i Hz',
  (rate) => {
    const read = makePitchReader(rate)
    const weak = harmonic(110, rate)
    const quiet = noise(PREFIX, QUIET).map((x) => x + 0.02)
    expect(play(read, weak)).toEqual([])
    expect(play(read, quiet)).toEqual([])
    const readings = play(read, weak)
    expect(readings).toHaveLength(10)
    for (const hz of readings) expect(hz).toBeCloseTo(110, 1)
    expect(play(read, noise(PREFIX, -79))).toEqual([])
    expect(play(read, weak)).toEqual([])
    expect(play(read, level(weak, -48))).toHaveLength(10)
    expect(play(read, quiet)).toEqual([])
    expect(play(read, weak)).toHaveLength(10)
  },
)

it('EC-noise-reset isolates sessions and clears the learned floor during reference playback', () => {
  const quiet = noise(PREFIX, QUIET)
  const weak = harmonic(196, SAMPLE_RATE)
  const read = makePitchReader()
  play(read, quiet)
  expect(play(read, weak)).toHaveLength(10)
  expect(play(makePitchReader(), weak)).toEqual([])
  const suppressed = vi
    .spyOn(pitchGate, 'isPitchDetectionSuppressed')
    .mockReturnValue(true)
  try {
    expect(play(read, quiet)).toEqual([])
  } finally {
    suppressed.mockRestore()
  }
  expect(play(read, weak)).toEqual([])
})

it('EC-faint-noise keeps hum, ambient noise and noise-floor fluctuations blank after calibration', () => {
  const low = [49.9, 50, 50.1, 59.8, 60, 60.2, 100, 120, 150, 180].map((hz) =>
    harmonic(hz, SAMPLE_RATE),
  )
  const rooms = ['fan', 'traffic', 'crowd'].map((name) =>
    level(loadFixture(name + '.wav', 'room'), FAINT),
  )
  const rising = [...rooms, noise(24 * HOP, FAINT)].map((pcm) =>
    pcm.map((value, i) => value * 10 ** ((QUIET - FAINT + (28 * i) / pcm.length) / 20)),
  )
  const controls = [
    ...low,
    ...rooms,
    ...rising,
    harmonic(220, SAMPLE_RATE, 0),
    harmonic(4902, SAMPLE_RATE, 0),
    harmonic(7430, SAMPLE_RATE, 0),
    level(harmonic(220, SAMPLE_RATE), -85),
  ]
  for (const pcm of controls) {
    const read = makePitchReader()
    expect(play(read, noise(PREFIX, QUIET))).toEqual([])
    expect(play(read, pcm)).toEqual([])
  }
})

it('EC-floor-invalid discards the estimate on invalid input and digital silence', () => {
  const quiet = noise(PREFIX, QUIET)
  const weak = harmonic(196, SAMPLE_RATE)
  const read = makePitchReader()
  for (const value of [0, Number.NaN]) {
    play(read, quiet)
    expect(play(read, weak)).toHaveLength(10)
    expect(read(new Float32Array(WINDOW).fill(value)).frequency).toBeNull()
    expect(play(read, weak)).toEqual([])
  }
})

it('EC-floor-invalid ignores quiet windows with no valid sample rate', () => {
  const floor = createNoiseFloor()
  const quiet = noise(WINDOW, QUIET)
  for (const rate of [0, -1, Number.NaN, Infinity, 0]) {
    expect(detectPitch(quiet, rate, undefined, undefined, floor)).toBeNull()
  }
  const weak = harmonic(196, SAMPLE_RATE).subarray(0, WINDOW)
  expect(detectPitch(weak, SAMPLE_RATE, undefined, undefined, floor)).toBeNull()
})

it('EC-floor-margin requires five windows and a 12 dB margin over their median', () => {
  const floor = createNoiseFloor()
  const read = (pcm: Float32Array) =>
    detectPitch(pcm, SAMPLE_RATE, undefined, undefined, floor)
  const weak = harmonic(196, SAMPLE_RATE).subarray(0, WINDOW)
  for (let i = 0; i < 4; i += 1) read(noise(WINDOW, -86))
  expect(read(level(weak, -73))).toBeNull()
  expect(read(level(weak, -75))).toBeNull()
  expect(read(level(weak, -73))?.frequency).toBeCloseTo(196, 1)
})

import { describe, expect, it, vi } from 'vitest'

import { centsBetween, midiToPitch, midiToFrequency } from '../core/music'
import { loadFixture, makePitchReader, measure, SAMPLE_RATE } from '../test/recording'
import { level, noise } from '../test/recordingConditions'
import { transition } from '../test/room'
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

const recordedTakes = [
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
    const takes = recordedTakes.filter((take) => take[3] === instrument)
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
    expect(detectPitch(quiet, rate, { noise: floor })).toBeNull()
  }
  const weak = harmonic(196, SAMPLE_RATE).subarray(0, WINDOW)
  expect(detectPitch(weak, SAMPLE_RATE, { noise: floor })).toBeNull()
})

it('EC-floor-margin requires five windows and a 12 dB margin over their median', () => {
  const floor = createNoiseFloor()
  const read = (pcm: Float32Array) => detectPitch(pcm, SAMPLE_RATE, { noise: floor })
  const weak = harmonic(196, SAMPLE_RATE).subarray(0, WINDOW)
  for (let i = 0; i < 4; i += 1) read(noise(WINDOW, -86))
  expect(read(level(weak, -73))).toBeNull()
  expect(read(level(weak, -75))).toBeNull()
  expect(read(level(weak, -73))?.frequency).toBeCloseTo(196, 1)
})

function decay(name: string, db: number) {
  const source = level(loadFixture(name + '.wav', 'recorded-strings'), db)
  // Drop another 24 dB by the end of each take. No calibration prefix.
  return source.map((x, i) => x * 10 ** ((-1.2 * i) / source.length))
}

it.each([
  ['bass', 66],
  ['guitar', 56],
  ['ukulele', 32],
  ['violin', 59],
  ['viola', 40],
  ['cello', 68],
  ['double-bass', 58],
] as const)(
  'EC-adaptive-tail follows fading %s notes after an immediate start',
  (instrument, floor) => {
    let correct = 0
    for (const [name, midi, hz, kind] of recordedTakes) {
      if (kind !== instrument) continue
      const result = measure(decay(name, -52), midiToPitch(midi), hz, 0, kind)
      expect(result.wrongNoteWindows, name).toBe(0)
      expect(result.firstCorrectMs, name).not.toBeNull()
      correct += result.correctWindows
    }
    console.log('[immediate decay]', instrument, correct)
    expect(correct).toBeGreaterThanOrEqual(floor)
  },
)

it.each([44100, 48000])(
  'EC-adaptive-tail requires fresh support at %i Hz and never seeds a new note',
  (rate) => {
    const loud = level(harmonic(196, rate), -45)
    const weak = harmonic(196, rate)
    const read = makePitchReader(rate)
    expect(play(read, loud)).toHaveLength(10)
    expect(play(read, weak)).toHaveLength(11)
    expect(play(read, harmonic(196, rate, 0))).toHaveLength(0)
    expect(play(read, loud)).toHaveLength(10)
    expect(play(read, harmonic(220, rate))).toHaveLength(0)
    expect(play(read, loud)).toHaveLength(10)
    expect(play(read, level(weak, -83))).toHaveLength(0)
    const calibrated = makePitchReader(rate)
    expect(play(calibrated, noise(PREFIX, -79))).toEqual([])
    expect(play(calibrated, loud)).toHaveLength(10)
    expect(play(calibrated, weak)).toEqual([])
  },
)

it.each([44100, 48000])(
  'EC-partial-recovery resolves an isolated quiet root under a louder second partial at %i Hz',
  (rate) => {
    for (const hz of [82.41, 110, 196, 220, 329.63, 440]) {
      const pcm = Float32Array.from({ length: WINDOW }, (_, i) => {
        const x = (2 * Math.PI * i * hz) / rate
        return 0.3 * (0.06 * Math.sin(x + 0.25) + Math.sin(2 * x))
      })
      const result = detectPitch(pcm, rate)
      expect(result?.frequency, String(hz)).toBeCloseTo(hz, 0)
    }
  },
)

function stressScores(
  kind: (typeof recordedTakes)[number][3],
  mix: (pcm: Float32Array, hz: number) => Float32Array,
) {
  let correct = 0
  let wrong = 0
  let octaves = 0
  let tracked = 0
  for (const [name, midi, hz, instrument] of recordedTakes) {
    if (instrument !== kind) continue
    const wave = loadFixture(name + '.wav', 'recorded-strings')
    const result = measure(mix(wave, hz), midiToPitch(midi), hz, 0, instrument)
    correct += result.correctWindows
    wrong += result.wrongNoteWindows
    octaves += result.octaveErrors
    tracked += Number(result.firstCorrectMs !== null)
  }
  return { correct, wrong, octaves, tracked }
}

// Independent timing and accuracy budgets for each instrument and background.
// Minimum totals for crowd, traffic and fan are 344, 342 and 344 of 570.
describe.each([
  { instrument: 'bass', takes: 6, crowd: 53, traffic: 54, fan: 49, wrong: 1, octaves: 1 },
  {
    instrument: 'guitar',
    takes: 6,
    crowd: 46,
    traffic: 44,
    fan: 43,
    wrong: 0,
    octaves: 0,
  },
  {
    instrument: 'ukulele',
    takes: 4,
    crowd: 28,
    traffic: 25,
    fan: 29,
    wrong: 3,
    octaves: 0,
  },
  {
    instrument: 'violin',
    takes: 6,
    crowd: 56,
    traffic: 56,
    fan: 62,
    wrong: 0,
    octaves: 0,
  },
  {
    instrument: 'viola',
    takes: 4,
    crowd: 42,
    traffic: 43,
    fan: 40,
    wrong: 0,
    octaves: 0,
  },
  {
    instrument: 'cello',
    takes: 6,
    crowd: 63,
    traffic: 61,
    fan: 66,
    wrong: 0,
    octaves: 0,
  },
  {
    instrument: 'double-bass',
    takes: 6,
    crowd: 56,
    traffic: 59,
    fan: 55,
    wrong: 0,
    octaves: 0,
  },
] as const)('$instrument with rising room noise', (floor) => {
  it.each(['crowd', 'traffic', 'fan'] as const)(
    'EC-rising-room keeps tracking through rising %s noise',
    (name) => {
      const bed = level(loadFixture(name + '.wav', 'room'), -48)
      const rising = bed.map((x, i) => x * 10 ** ((i / bed.length - 1) * 0.9))
      const scores = stressScores(floor.instrument, (wave) =>
        level(wave, -40).map(
          (x, i) => Math.round((x + (rising[i] ?? 0)) * 32768) / 32768,
        ),
      )
      console.log('[rising room]', floor.instrument, name, scores)
      expect(scores.tracked).toBe(floor.takes)
      expect(scores.correct).toBeGreaterThanOrEqual(floor[name])
      expect(scores.wrong).toBeLessThanOrEqual(name === 'fan' ? floor.wrong : 0)
      expect(scores.octaves).toBeLessThanOrEqual(name === 'fan' ? floor.octaves : 0)
    },
  )
})

// At least 33 tracked takes and 299 correct windows, at most 74 wrong.
it.each([
  ['bass', 6, 38, 16],
  ['guitar', 6, 60, 7],
  ['ukulele', 4, 39, 0],
  ['violin', 6, 53, 8],
  ['viola', 4, 37, 2],
  ['cello', 4, 41, 14],
  ['double-bass', 3, 31, 27],
] as const)(
  'EC-partial-recovery handles severe even-partial emphasis on %s',
  (instrument, tracked, correct, wrong) => {
    const scores = stressScores(instrument, (pcm, hz) => {
      const delay = Math.round(SAMPLE_RATE / (2 * hz))
      return level(
        pcm.map((x, i) => x + 0.8 * (pcm[i - delay] ?? 0)),
        -28,
      )
    })
    console.log('[strong partials]', instrument, scores)
    expect(scores.tracked).toBeGreaterThanOrEqual(tracked)
    expect(scores.correct).toBeGreaterThanOrEqual(correct)
    expect(scores.wrong).toBeLessThanOrEqual(wrong)
    expect(scores.octaves).toBeLessThanOrEqual(wrong)
  },
)

it('EC-quiet-impulse recovers a faint note after sustained silence and rejects an impulse on decay', () => {
  const read = makePitchReader()
  const quiet = noise(HOP * 60, -98)
  expect(play(read, quiet)).toEqual([])
  const take = level(loadFixture('guitar-e2_vl4_rr1_1.wav', 'recorded-strings'), FAINT)
  const onset = play(read, take.subarray(0, 4 * HOP))
  expect(onset.length).toBeGreaterThan(0)
  const tail = play(read, take.subarray(3 * HOP))
  for (const hz of [...onset, ...tail])
    expect(Math.abs(centsBetween(hz, 82.45))).toBeLessThan(50)
  expect(onset.length + tail.length).toBeGreaterThanOrEqual(5)
  const pulse = new Float32Array(WINDOW)
  pulse[HOP + 64] = 0.25
  expect(read(pulse).frequency).toBeNull()
  for (const db of [-72, -48, -24]) {
    const fan = level(loadFixture('fan.wav', 'room'), db)
    expect(play(read, fan)).toEqual([])
  }
})

function fadingSecond(
  hz: number,
  rate: number,
  ratio = 0.082,
  offset = 0.45,
  ambient = -120,
) {
  const length = 13 * HOP
  const tone = Float32Array.from({ length }, (_, i) => {
    const phase = (2 * Math.PI * hz * i) / rate
    return (
      ratio * Math.sin(phase + offset) + Math.sin(2 * phase) + 0.01 * Math.sin(3 * phase)
    )
  })
  const bed = noise(length, ambient)
  return level(tone, -46).map(
    (x, i) =>
      x * 10 ** (-1.45 * Math.max(0, (i - 4 * HOP) / (length - 4 * HOP))) + (bed[i] ?? 0),
  )
}

it.each([44100, 48000])(
  'EC-octave-cents keeps detuned decays outside ±8 cents after octave correction at %i Hz',
  (rate) => {
    for (const midi of [33, 36, 40, 45, 50, 55, 59, 62, 64, 67, 69]) {
      for (const shift of [-9, 9]) {
        const hz = midiToFrequency(midi) * 2 ** (shift / 1200)
        const result = measure(
          fadingSecond(hz, rate),
          midiToPitch(midi),
          hz,
          0,
          'bass',
          rate,
        )
        const label = JSON.stringify({ midi, shift })
        expect(result.greenWindows, label).toBe(0)
        expect(result.wrongNoteWindows, label).toBe(0)
        expect(result.correctWindows, label).toBeGreaterThanOrEqual(8)
      }
    }
  },
)

// Each take rings over the nearest distinct pitch available on that instrument.
it.each(recordedTakes)(
  'EC-ringing-overlap reacquires the nearest recorded neighbour of %s without an intermediate note',
  (name, midi, first, instrument) => {
    const neighbour = recordedTakes
      .filter(([, other, , kind]) => kind === instrument && midi !== other)
      .sort((a, b) => Math.abs(a[1] - midi) - Math.abs(b[1] - midi))[0]
    if (!neighbour) throw new Error('Missing second take for ' + name)
    const source = (file: string) => loadFixture(file + '.wav', 'recorded-strings')
    const change = 8 * HOP
    const pcm = transition(source(name), source(neighbour[0]), change)
    const read = makePitchReader()
    let initial = 0
    let final = 0
    for (let end = WINDOW; end <= pcm.length; end += HOP) {
      const { frequency } = read(pcm.subarray(end - WINDOW, end))
      if (frequency === null) continue
      const old = Math.abs(centsBetween(frequency, first)) < 50
      const next = Math.abs(centsBetween(frequency, neighbour[2])) < 50
      expect(old || next, String(frequency)).toBe(true)
      if (end <= change) initial += Number(old)
      if (end > change) final += Number(next)
      if (final) expect(next).toBe(true)
    }
    expect(initial).toBeGreaterThanOrEqual(1)
    expect(final).toBeGreaterThanOrEqual(7)
  },
)

it.each([44100, 48000])(
  'EC-octave-phase verifies the full period of fading bass notes at %i Hz',
  (rate) => {
    for (const midi of [33, 36, 40, 45]) {
      for (const [ratio, offset, shift] of [
        [0.19, 0, -9],
        [0.12, 2.1, 9],
        [0.19, 4.2, -10],
      ] as const) {
        const hz = midiToFrequency(midi) * 2 ** (shift / 1200)
        const m = measure(
          fadingSecond(hz, rate, ratio, offset, -105),
          midiToPitch(midi),
          hz,
          0,
          'bass',
          rate,
        )
        const label = JSON.stringify({ midi, offset, shift })
        expect(m.correctWindows, label).toBeGreaterThanOrEqual(8)
        expect(m.wrongNoteWindows, label).toBe(0)
        expect(m.greenWindows, label).toBe(0)
      }
    }
  },
)

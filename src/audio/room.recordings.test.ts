import { expect, it } from 'vitest'
import { midiToPitch, centsBetween } from '../core/music'
import { loadFixture, measure, makePitchReader, SAMPLE_RATE } from '../test/recording'
import { roomMix, reflected, transition } from '../test/room'
import { signalRms } from './pitchDetector'

const backgrounds = ['fan', 'traffic', 'crowd']
const nylon = [
  { name: 'nylon-e2', midi: 40, hz: 82.44 },
  { name: 'nylon-e4', midi: 64, hz: 329.84 },
]
function room(name: string) {
  return loadFixture(name + '.wav', 'room')
}

it.each(backgrounds)('EC-room-noise rejects %s alone at three levels', (name) => {
  const background = room(name)
  for (const db of [-24, -42, -56]) {
    const pcm = roomMix(background, db)
    expect(20 * Math.log10(signalRms(pcm))).toBeCloseTo(db, 2)
    const metrics = measure(pcm, midiToPitch(40), 82.44, 0, 'guitar')
    expect(metrics.noReadingWindows).toBe(15)
    expect(metrics.greenWindows).toBe(0)
  }
})

it.each(nylon)(
  'EC-room-mix tracks independent $name with ambient noise and reflections',
  ({ name, midi, hz }) => {
    const raw = room(name)
    for (const background of backgrounds) {
      for (const db of [-24, -42]) {
        const echo = reflected(raw)
        const pcm = roomMix(echo, db, room(background), 15)
        const dry = roomMix(echo, db)
        const residual = pcm.map((x, i) => x - (dry[i] ?? 0))
        expect(20 * Math.log10(signalRms(residual))).toBeCloseTo(db - 15, 2)
        expect(pcm.every((x) => Math.abs(x) <= 1)).toBe(true)
        const metrics = measure(pcm, midiToPitch(midi), hz, 0, 'guitar')
        expect(metrics.wrongNoteWindows, background).toBe(0)
        expect(metrics.correctWindows, background).toBeGreaterThanOrEqual(7)
        expect(metrics.firstCorrectMs, background).toBeLessThan(750)
      }
    }
  },
)

it('EC-reflections delays a decaying series of room echoes', () => {
  const impulse = new Float32Array(SAMPLE_RATE)
  impulse[0] = 1
  const result = reflected(impulse)
  expect(result[0]).toBe(1)
  expect(result[Math.round(SAMPLE_RATE * 0.023)]).toBeCloseTo(0.35)
  expect(result[Math.round(SAMPLE_RATE * 0.071)]).toBeCloseTo(0.18)
  expect(result[Math.round(SAMPLE_RATE * 0.143)]).toBeCloseTo(0.09)
})

it.each(['inside', 'edge', 'outside'])(
  'EC-mic-position tracks a real %s microphone on the same A4',
  (position) => {
    const result = measure(
      room('piano-a4-' + position),
      midiToPitch(69),
      441,
      0,
      'guitar',
    )
    expect(result.wrongNoteWindows).toBe(0)
    expect(result.correctWindows).toBeGreaterThanOrEqual(10)
    expect(Math.max(...result.absoluteCents)).toBeLessThan(8)
  },
)

it.each([
  ['guitar-e2_vl4_rr1_1', 'guitar-a2_vl3_rr1_1', 82.45, 109.75],
  ['guitar-a2_vl3_rr1_1', 'guitar-e2_vl4_rr1_1', 109.75, 82.45],
  ['bass-a2_f_rr1', 'bass-e2_p_rr1', 54.84, 41.63],
] as const)(
  'EC-room-transition follows %s to %s through a ringing string',
  (from, to, first, next) => {
    const read = makePitchReader()
    const change = Math.round(0.75 * SAMPLE_RATE)
    const source = (name: string) => loadFixture(name + '.wav', 'recorded-strings')
    const pcm = transition(source(from), source(to), change)
    const windows: number[] = []
    for (let end = 8192; end <= pcm.length; end += 4096) {
      const { frequency } = read(pcm.subarray(end - 8192, end))
      if (frequency === null) continue
      const initial = Math.abs(centsBetween(frequency, first)) < 50
      const final = Math.abs(centsBetween(frequency, next)) < 50
      expect(initial || final).toBe(true)
      if (end <= change) expect(initial).toBe(true)
      if (end > change + 0.65 * SAMPLE_RATE) expect(final).toBe(true)
      windows.push(final ? end : -end)
    }
    expect(windows.filter((x) => x < 0 && -x <= change).length).toBeGreaterThanOrEqual(3)
    const hits = windows.filter((x) => x > 0)
    expect(hits.length).toBeGreaterThanOrEqual(6)
    expect(hits[0]).toBeLessThan(change + 0.65 * SAMPLE_RATE)
  },
)

it('EC-motor-tone preserves real plucks and clean fundamentals around mains frequencies', () => {
  for (const hz of [49.9, 50, 50.1, 59.8, 60, 60.2]) {
    for (const harmonics of [0, 0.3]) {
      const pcm = Float32Array.from({ length: 24576 }, (_, i) => {
        const phase = (2 * Math.PI * i * hz) / SAMPLE_RATE
        return (
          0.08 *
          Math.exp(-i / SAMPLE_RATE) *
          (Math.sin(phase) +
            harmonics * (Math.sin(2 * phase) + 0.5 * Math.sin(3 * phase)))
        )
      })
      const result = measure(pcm, midiToPitch(34), hz, 0, 'bass')
      expect(result.correctWindows).toBeGreaterThanOrEqual(3)
      expect(result.wrongNoteWindows).toBe(0)
    }
  }
})

it.each(nylon)(
  'EC-room-distance attenuates $name against a fixed crowd and a ringing neighbour',
  ({ name, hz, midi }) => {
    const string = reflected(room(name))
    const neighbour = loadFixture('guitar-a2_vl3_rr1_1.wav', 'recorded-strings')
    const crowd = room('crowd')
    for (const db of [-24, -30, -36]) {
      const pair = roomMix(string, db, neighbour, 20)
      const pcm = roomMix(pair, db, crowd, db + 51)
      const m = measure(pcm, midiToPitch(midi), hz, 0, 'guitar')
      expect(m.wrongNoteWindows).toBe(0)
      expect(m.correctWindows).toBeGreaterThanOrEqual(5)
    }
  },
)

it.each([
  ['violin', 'LLVln_ArcoVib_G3_f', 55, 195.67],
  ['cello', 'A2_f_g', 57, 220.28],
  ['double-bass', 'BKCtbss_SusNV_A1_v1_rr1', 45, 110.16],
] as const)(
  'EC-room-reserve tracks a reserved %s take with room noise',
  (instrument, name, midi, hz) => {
    for (const background of backgrounds) {
      const pcm = roomMix(reflected(room(name)), -36, room(background), 15)
      const m = measure(pcm, midiToPitch(midi), hz, 0, instrument)
      expect(m.correctWindows, background).toBeGreaterThanOrEqual(5)
      expect(m.wrongNoteWindows, background).toBe(0)
    }
  },
)

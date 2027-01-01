import { describe, expect, it } from 'vitest'

import { midiToPitch } from '../core/music'
import { suites, profiles, type Instrument, type Take } from '../test/recordingCorpus'
import { loadFixture, measure } from '../test/recording'
import { condition, type Condition } from '../test/recordingConditions'

function readTake(instrument: Instrument, source: string): Float32Array {
  return loadFixture(instrument + '-' + source + '.wav', 'recorded-strings')
}

function score(
  instrument: Instrument,
  [source, midi, hz]: Take,
  profile: Condition | null,
) {
  const raw = readTake(instrument, source)
  const samples = profile ? condition(raw, hz, profile) : raw
  expect(
    samples.every((x) => Math.abs(x) <= 1),
    source,
  ).toBe(true)
  const reading = measure(samples, midiToPitch(midi), hz, 0, instrument)
  const { absoluteCents, ...counts } = reading
  expect(counts.correctWindows + counts.noReadingWindows + counts.wrongNoteWindows).toBe(
    15,
  )
  expect(counts.wrongNoteWindows, source).toBe(counts.octaveErrors)
  const sorted = absoluteCents.sort((a, b) => a - b)
  return { source, ...counts, p50AbsCents: sorted[Math.floor(sorted.length / 2)] ?? null }
}

describe.each(suites)('recorded $instrument', ({ instrument, takes, minimum }) => {
  for (const [name, profile] of Object.entries(profiles)) {
    it('EC-ukulele-bowed tracks ' + name + ' windows', () => {
      const results = takes.map((take) => score(instrument, take, profile))
      const correct = results.reduce((sum, r) => sum + r.correctWindows, 0)
      const tracked = results.filter((r) => r.firstCorrectMs !== null).length
      const octaves = results.reduce((sum, r) => sum + r.octaveErrors, 0)
      console.info(
        '[instrument]',
        JSON.stringify({ instrument, name, correct, tracked, octaves, results }),
      )
      const minCorrect = minimum[name as keyof typeof profiles]
      for (const r of results) {
        expect(r.firstCorrectMs, r.source).toBeLessThan(1100)
        expect(r.p50AbsCents, r.source).toBeLessThan(25)
        if (name === 'original')
          expect(r.correctWindows, r.source).toBeGreaterThanOrEqual(6)
      }
      expect(octaves).toBe(0)
      expect(tracked).toBe(takes.length)
      expect(correct).toBeGreaterThanOrEqual(minCorrect)
    })
  }
})

it.each(['body-tap', 'chuck'])('EC-ukulele-percussion rejects ukulele %s', (file) => {
  const pcm = readTake('ukulele', file)
  const result = measure(pcm, midiToPitch(60), 261.63, 0, 'ukulele')
  expect(result.noReadingWindows).toBe(15)
  expect(result.greenWindows).toBe(0)
})

it.each([
  ['805550', 65, 342.32],
  ['805554', 67, 381.26],
] as const)(
  'EC-viola-flat detects flat viola %s without a green target',
  (file, midi, hz) => {
    const result = measure(readTake('viola', file), midiToPitch(midi), hz, 0, 'viola')
    expect(result.correctWindows).toBeGreaterThanOrEqual(9)
    expect(result.greenWindows).toBe(0)
  },
)

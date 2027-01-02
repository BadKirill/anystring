import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pitchToFrequency, type Pitch } from '../core/music'
import { loadFixture, measure, transpose, SAMPLE_RATE } from '../test/recording'
import { condition } from '../test/recordingConditions'

const MAX_FIRST_NOTE_MS = 850

const B0: Pitch = { note: 'B', octave: 0 }
const E1: Pitch = { note: 'E', octave: 1 }
const A0: Pitch = { note: 'A', octave: 0 }
const BASS_FIXTURES = [
  {
    file: 'b0-fretless-neck.wav',
    target: B0,
    referenceHz: 30.79,
    onsetMs: 80,
    shouldBeGreen: true,
  },
  {
    file: 'b0-fretless-bridge.wav',
    target: B0,
    referenceHz: 30.89,
    onsetMs: 80,
    shouldBeGreen: true,
  },
  {
    file: 'e1-yamaha.wav',
    target: E1,
    referenceHz: 41.2,
    onsetMs: 0,
    shouldBeGreen: true,
  },
  {
    file: 'a0-swagbass.wav',
    target: A0,
    referenceHz: 27.72,
    onsetMs: 0,
    shouldBeGreen: false,
  },
]

describe('recorded electric bass through the production pitch/target pipeline', () => {
  it.each(BASS_FIXTURES)(
    'tracks $file without an octave error',
    ({ file, target, referenceHz, onsetMs, shouldBeGreen }) => {
      const report = measure(loadFixture(file), target, referenceHz, onsetMs)
      console.info('[recorded bass]', file, JSON.stringify(report))
      const directory = process.env.LIFETIME_AUDIO_DIR
      if (directory)
        writeFileSync(
          join(directory, file + '.json'),
          JSON.stringify({
            file,
            firstCorrectMs: report.firstCorrectMs,
            correctWindows: report.correctWindows,
            wrongNoteWindows: report.wrongNoteWindows,
            octaveErrors: report.octaveErrors,
            greenWindows: report.greenWindows,
          }),
        )
      expect(report.firstCorrectMs).not.toBeNull()
      expect(report.firstCorrectMs).toBeLessThan(MAX_FIRST_NOTE_MS)
      expect(report.correctWindows).toBeGreaterThanOrEqual(3)
      expect(report.octaveErrors).toBe(0)
      expect(report.wrongNoteWindows).toBe(0)
      if (shouldBeGreen) expect(report.greenWindows).toBeGreaterThan(0)
      else
        expect(
          report.greenWindows,
          'a naturally sharp recording must not turn green',
        ).toBe(0)
    },
  )

  it.each([
    { db: -60 },
    { db: -24, emphasizeEven: true },
    { db: -50, snr: 12, emphasizeEven: true },
  ])('EC-low-bass-stress preserves A0, B0 and E1 under %j', (scenario) => {
    for (const { file, referenceHz, target, onsetMs, shouldBeGreen } of BASS_FIXTURES) {
      const pcm = condition(loadFixture(file), referenceHz, scenario)
      const report = measure(pcm, target, referenceHz, onsetMs)
      expect(report.correctWindows, file).toBeGreaterThanOrEqual(11)
      expect(report.wrongNoteWindows, file).toBe(0)
      expect(report.firstCorrectMs, file).toBeLessThan(MAX_FIRST_NOTE_MS)
      if (!shouldBeGreen) expect(report.greenWindows, file).toBe(0)
    }
  })

  it.each([45, -45, 1200])(
    'does not mark a real B string shifted by %i cents as tuned for B0',
    (shift) => {
      const original = loadFixture('b0-fretless-neck.wav')
      const expected = pitchToFrequency(B0) * 2 ** (shift / 1200)
      const report = measure(transpose(original, shift), B0, expected, 0)
      console.info('[recorded bass negative]', shift, JSON.stringify(report))
      expect(report.correctWindows).toBeGreaterThan(0)
      expect(report.octaveErrors).toBe(0)
      expect(report.greenWindows).toBe(0)
    },
  )

  it('never shows a reading or green target for silence', () => {
    const report = measure(new Float32Array(SAMPLE_RATE), B0, pitchToFrequency(B0), 0)
    expect(report.firstCorrectMs).toBeNull()
    expect(report.noReadingWindows).toBeGreaterThan(0)
    expect(report.greenWindows).toBe(0)
  })
})

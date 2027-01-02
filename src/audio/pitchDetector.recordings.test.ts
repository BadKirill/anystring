import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { centsBetween, pitchToFrequency, type Pitch } from '../core/music'
import {
  initialPitchStabilizerState,
  stabilizePitchDisplay,
} from '../core/signal/pitchStabilizer'
import { initialTargetPass, stepTargetPass } from '../core/signal/targetPass'
import { analyzeString, type Tuning } from '../core/tunings'
import { createMicWindowHandler } from './micWindowHandler'
import type { PitchState } from './pitchState'

// Match the capture worklet; latency here is audio time, not elapsed device time.
const WINDOW = 8192
const HOP = 4096
const SAMPLE_RATE = 44100
const MAX_FIRST_NOTE_MS = 850

function loadFixture(file: string): Float32Array<ArrayBuffer> {
  const bytes = readFileSync(
    new URL('../../fixtures/recorded-bass/' + file, import.meta.url),
  )
  if (
    bytes.toString('ascii', 0, 4) !== 'RIFF' ||
    bytes.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    throw new Error('Expected RIFF/WAVE fixture: ' + file)
  }

  for (let offset = 12; offset + 8 <= bytes.length;) {
    const kind = bytes.toString('ascii', offset, offset + 4)
    const length = bytes.readUInt32LE(offset + 4)
    const start = offset + 8
    if (start + length > bytes.length) throw new Error('Truncated WAV chunk')
    if (kind === 'fmt ') {
      expect(bytes.readUInt16LE(start)).toBe(1)
      expect(bytes.readUInt16LE(start + 2)).toBe(1)
      expect(bytes.readUInt32LE(start + 4)).toBe(SAMPLE_RATE)
      expect(bytes.readUInt16LE(start + 14)).toBe(16)
    }
    if (kind === 'data') {
      return Float32Array.from({ length: length / 2 }, (_, i) => {
        return bytes.readInt16LE(start + 2 * i) / 32768
      })
    }
    offset = start + length + (length % 2)
  }
  throw new Error('Missing WAV data')
}

function transpose(pcm: Float32Array, cents: number): Float32Array<ArrayBuffer> {
  const ratio = 2 ** (cents / 1200)
  return Float32Array.from({ length: Math.floor(pcm.length / ratio) }, (_, i) => {
    const x = i * ratio
    const left = Math.floor(x)
    const a = pcm[left] ?? 0
    return a + (x - left) * ((pcm[left + 1] ?? a) - a)
  })
}

function makePitchReader() {
  let pitch: PitchState = {
    status: 'listening',
    frequency: null,
    clarity: null,
    error: null,
  }
  const handle = createMicWindowHandler(
    () => true,
    [],
    (action) => {
      pitch = typeof action === 'function' ? action(pitch) : action
    },
  )
  return (frame: Float32Array) => {
    handle(frame, SAMPLE_RATE)
    return pitch
  }
}

function makeTargetReader(target: Pitch) {
  const tuning: Tuning = {
    id: 'fixture',
    name: 'Fixture',
    instrument: 'bass',
    strings: [{ pitch: target }],
  }
  let stabilizer = initialPitchStabilizerState()
  let targetPass = initialTargetPass()
  return (pitch: PitchState, ms: number): boolean => {
    const analysis =
      pitch.frequency === null ? null : analyzeString(pitch.frequency, tuning, 0)
    const active = analysis !== null
    const reading = analysis ?? {
      cents: 0,
      direction: 'in-tune' as const,
      stringIndex: 0,
    }
    const pass = stepTargetPass(targetPass, {
      tuningKey: tuning.id,
      stringIndex: active ? reading.stringIndex : null,
      cents: active ? reading.cents : null,
    })
    targetPass = pass.state
    const display = stabilizePitchDisplay(stabilizer, {
      cents: reading.cents,
      direction: reading.direction,
      clarity: pitch.clarity ?? 0,
      nowMs: ms,
      hasSignal: active,
    })
    stabilizer = display.state
    return active && (pass.passed || display.direction === 'in-tune')
  }
}

function measure(pcm: Float32Array, target: Pitch, expectedHz: number, onsetMs: number) {
  const readPitch = makePitchReader()
  const readTarget = makeTargetReader(target)
  const metrics = {
    firstCorrectMs: null as number | null,
    noReadingWindows: 0,
    correctWindows: 0,
    wrongNoteWindows: 0,
    octaveErrors: 0,
    greenWindows: 0,
  }
  for (let end = WINDOW; end <= pcm.length; end += HOP) {
    const ms = (end * 1000) / SAMPLE_RATE
    const pitch = readPitch(pcm.subarray(end - WINDOW, end))
    if (readTarget(pitch, ms)) metrics.greenWindows += 1
    if (pitch.frequency === null) {
      metrics.noReadingWindows += 1
      continue
    }
    const error = centsBetween(pitch.frequency, expectedHz)
    if (Math.abs(error) < 50) {
      metrics.firstCorrectMs ??= Math.round(ms - onsetMs)
      metrics.correctWindows += 1
    } else {
      metrics.wrongNoteWindows += 1
      const octaves = Math.round(error / 1200)
      if (octaves !== 0 && Math.abs(error - octaves * 1200) < 50)
        metrics.octaveErrors += 1
    }
  }
  return metrics
}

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

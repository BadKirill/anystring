import { readFileSync } from 'node:fs'
import { expect } from 'vitest'

import { centsBetween, type Pitch } from '../core/music'
import {
  initialPitchStabilizerState,
  stabilizePitchDisplay,
} from '../core/signal/pitchStabilizer'
import { initialTargetPass, stepTargetPass } from '../core/signal/targetPass'
import { analyzeString, type Tuning } from '../core/tunings'
import { createMicWindowHandler } from '../audio/micWindowHandler'
import type { PitchState } from '../audio/pitchState'

// Match the capture worklet; latency here is audio time, not elapsed device time.
const WINDOW = 8192
const HOP = 4096
export const SAMPLE_RATE = 44100

export function loadFixture(
  file: string,
  folder = 'recorded-bass',
): Float32Array<ArrayBuffer> {
  const bytes = readFileSync(
    new URL('../../fixtures/' + folder + '/' + file, import.meta.url),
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

export function transpose(pcm: Float32Array, cents: number): Float32Array<ArrayBuffer> {
  const ratio = 2 ** (cents / 1200)
  return Float32Array.from({ length: Math.floor(pcm.length / ratio) }, (_, i) => {
    const x = i * ratio
    const left = Math.floor(x)
    const a = pcm[left] ?? 0
    return a + (x - left) * ((pcm[left + 1] ?? a) - a)
  })
}

export function makePitchReader(rate = SAMPLE_RATE) {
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
    handle(frame, rate)
    return pitch
  }
}

function makeTargetReader(target: Pitch, instrument: Tuning['instrument']) {
  const tuning: Tuning = {
    id: 'fixture',
    name: 'Fixture',
    instrument,
    strings: [{ pitch: target }],
  }
  let stabilizer = initialPitchStabilizerState()
  let targetPass = initialTargetPass()
  return (pitch: PitchState, ms: number) => {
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
    if (!active) return null
    if (reading.direction === 'in-tune') return 'rawGreenWindows'
    if (display.direction === 'in-tune') return 'heldGreenWindows'
    return pass.passed ? 'passOnlyWindows' : null
  }
}

function isOctaveError(error: number): boolean {
  const octaves = Math.round(error / 1200)
  return octaves !== 0 && Math.abs(error - octaves * 1200) < 50
}

export function measure(
  pcm: Float32Array,
  target: Pitch,
  expectedHz: number,
  onsetMs: number,
  instrument: Tuning['instrument'] = 'bass',
  rate = SAMPLE_RATE,
) {
  const readPitch = makePitchReader(rate)
  const readTarget = makeTargetReader(target, instrument)
  const metrics = {
    firstCorrectMs: null as number | null,
    noReadingWindows: 0,
    correctWindows: 0,
    wrongNoteWindows: 0,
    octaveErrors: 0,
    greenWindows: 0,
    rawGreenWindows: 0,
    heldGreenWindows: 0,
    passOnlyWindows: 0,
    absoluteCents: [] as number[],
  }
  for (let end = WINDOW; end <= pcm.length; end += HOP) {
    const ms = (end * 1000) / rate
    const pitch = readPitch(pcm.subarray(end - WINDOW, end))
    const indication = readTarget(pitch, ms)
    if (indication) {
      metrics[indication] += 1
      metrics.greenWindows += 1
    }
    if (pitch.frequency === null) {
      metrics.noReadingWindows += 1
      continue
    }
    const error = centsBetween(pitch.frequency, expectedHz)
    metrics.absoluteCents.push(Math.abs(error))
    if (Math.abs(error) < 50) {
      metrics.firstCorrectMs ??= Math.round(ms - onsetMs)
      metrics.correctWindows += 1
    } else {
      metrics.wrongNoteWindows += 1
      metrics.octaveErrors += Number(isOctaveError(error))
    }
  }
  return metrics
}

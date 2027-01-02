import { afterEach, describe, expect, it, vi } from 'vitest'

import { createMicWindowHandler } from './micWindowHandler'
import * as pitchGate from './pitchGate'
import type { MicObserver, PitchState } from './pitchState'

const SAMPLE_RATE = 48000
const WINDOW_SIZE = 8192

function pluckedTone(frequency: number, gain = 1): Float32Array {
  const samples = new Float32Array(WINDOW_SIZE)
  for (let i = 0; i < WINDOW_SIZE; i += 1) {
    const t = i / SAMPLE_RATE
    const envelope = Math.exp(-t * 1.5)
    samples[i] =
      gain *
      envelope *
      (Math.sin(2 * Math.PI * frequency * t) +
        0.5 * Math.sin(2 * Math.PI * 2 * frequency * t) +
        0.25 * Math.sin(2 * Math.PI * 3 * frequency * t))
  }
  return samples
}

function emptyState(): PitchState {
  return { status: 'listening', error: null, frequency: null, clarity: null }
}

describe('createMicWindowHandler', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function stream() {
    let state = emptyState()
    const handle = createMicWindowHandler(
      () => true,
      [],
      (update) => {
        state = typeof update === 'function' ? update(state) : update
      },
    )
    return (frame: Float32Array) => {
      handle(frame, SAMPLE_RATE)
      return state.frequency
    }
  }

  it('EC-blank-render coalesces silence and publishes the first loss and each real reading', () => {
    let state = emptyState()
    const handle = createMicWindowHandler(
      () => true,
      [],
      (update) => {
        state = typeof update === 'function' ? update(state) : update
      },
    )
    const quiet = new Float32Array(WINDOW_SIZE)
    const note = pluckedTone(220)
    const initial = state
    handle(quiet, SAMPLE_RATE)
    expect(state).toBe(initial)
    handle(note, SAMPLE_RATE)
    handle(note, SAMPLE_RATE)
    expect(state.frequency).toBeCloseTo(220, 0)
    const first = state.readingId
    handle(note, SAMPLE_RATE)
    expect(state.readingId).not.toBe(first)
    handle(quiet, SAMPLE_RATE)
    expect(state.frequency).toBeNull()
    const loss = state
    handle(quiet, SAMPLE_RATE)
    expect(state).toBe(loss)
    handle(note, SAMPLE_RATE)
    expect(state.frequency).toBeNull()
    handle(note, SAMPLE_RATE)
    expect(state.frequency).toBeCloseTo(220, 0)
  })

  it('EC-fast-pitch publishes a clear short note at sample 12288', () => {
    const read = stream()
    const pcm = Float32Array.from(
      { length: 12288 },
      (_, i) => 0.2 * Math.sin((2 * Math.PI * 330 * i) / SAMPLE_RATE),
    )
    expect(read(pcm.subarray(0, 8192))).toBeNull()
    expect(read(pcm.subarray(4096))).toBeCloseTo(330, 0)
  })

  it('preserves the issued pitch when React processes the update after a reset', () => {
    const queue: (PitchState | ((state: PitchState) => PitchState))[] = []
    const handle = createMicWindowHandler(
      () => true,
      [],
      (update) => {
        queue.push(update)
      },
    )
    handle(pluckedTone(220), SAMPLE_RATE)
    handle(pluckedTone(220), SAMPLE_RATE)
    handle(new Float32Array(WINDOW_SIZE), SAMPLE_RATE)
    const second = queue[1]
    const pitch = typeof second === 'function' ? second(emptyState()) : second
    expect(pitch?.frequency).toBeCloseTo(220, 0)
  })

  it('EC-shared-pluck rejects a burst heard twice only in the overlap', () => {
    const read = stream()
    const pcm = new Float32Array(12288)
    pcm.set(pluckedTone(880).subarray(0, 4096), 4096)
    expect(read(pcm.subarray(0, 8192))).toBeNull()
    expect(read(pcm.subarray(4096))).toBeNull()
  })

  it('EC-rapid-change holds one jump then accepts a corroborated new note', () => {
    const read = stream()
    for (let i = 0; i < 5; i += 1) read(pluckedTone(110))
    expect(read(pluckedTone(146.83))).toBeCloseTo(110, 0)
    expect(read(pluckedTone(146.83))).toBeCloseTo(146.83, 0)
    expect(read(pluckedTone(146.83))).toBeCloseTo(146.83, 0)
  })

  it.each([2, 3, 4])(
    'EC-brief-partial rejects a brief harmonic ×%i but follows a sustained new string',
    (n) => {
      const read = stream()
      const base = 82.41
      for (let i = 0; i < 4; i += 1) read(pluckedTone(base))
      expect(read(pluckedTone(n * base))).toBeCloseTo(base, 0)
      expect(read(pluckedTone(n * base))).toBeNull()
      expect(read(pluckedTone(n * base))).toBeNull()
      expect(read(pluckedTone(n * base))).toBeCloseTo(n * base, 0)
    },
  )

  it('EC-true-octave changes octave on a new A3 after A2 without requiring silence', () => {
    let state = emptyState()
    const handler = createMicWindowHandler(
      () => true,
      [],
      (update) => {
        state = typeof update === 'function' ? update(state) : update
      },
    )
    for (const hz of [110, 220, 110]) {
      for (let i = 0; i < 6; i += 1) handler(pluckedTone(hz), SAMPLE_RATE)
      expect(state.frequency).toBeCloseTo(hz, 0)
    }
  })

  it('ignores windows while inactive', () => {
    const setState = vi.fn()
    const recent: number[] = []
    const handler = createMicWindowHandler(() => false, recent, setState)
    handler(pluckedTone(440), SAMPLE_RATE)
    expect(setState).not.toHaveBeenCalled()
  })

  it('EC-suppress-clear blanks a frozen pitch while the reference tone is playing', () => {
    const states: PitchState[] = []
    const setState = vi.fn((update: PitchState | ((prev: PitchState) => PitchState)) => {
      const prev = states[states.length - 1] ?? {
        ...emptyState(),
        frequency: 440,
        clarity: 0.95,
      }
      states.push(typeof update === 'function' ? update(prev) : update)
    })
    const recent = [440, 440, 440]
    vi.spyOn(pitchGate, 'isPitchDetectionSuppressed').mockReturnValue(true)
    const handler = createMicWindowHandler(() => true, recent, setState)
    handler(pluckedTone(440), SAMPLE_RATE)
    expect(recent).toHaveLength(0)
    expect(states[states.length - 1]?.frequency).toBeNull()
  })

  it('EC-confirm-3 waits for three readings when the first two drift', () => {
    const setState = vi.fn((update: PitchState | ((prev: PitchState) => PitchState)) => {
      if (typeof update === 'function') {
        update(emptyState())
      }
    })
    const recent: number[] = []
    const handler = createMicWindowHandler(() => true, recent, setState)
    const a4 = pluckedTone(440)
    handler(pluckedTone(450), SAMPLE_RATE)
    handler(a4, SAMPLE_RATE)
    expect(recent).toHaveLength(2)
    const published = setState.mock.calls[setState.mock.calls.length - 1]?.[0]
    const afterTwo = typeof published === 'function' ? published(emptyState()) : published
    expect(afterTwo?.frequency).toBeNull()
    handler(a4, SAMPLE_RATE)
    const last = setState.mock.calls[setState.mock.calls.length - 1]?.[0]
    const afterThree = typeof last === 'function' ? last(emptyState()) : last
    expect(afterThree?.frequency).toBeCloseTo(440, 0)
    expect(afterThree?.clarity).toBeGreaterThan(0.8)
  })

  it('EC-jump-150 clears the window on silence or a huge jump', () => {
    const states: PitchState[] = []
    const setState = vi.fn((update: PitchState | ((prev: PitchState) => PitchState)) => {
      const next = typeof update === 'function' ? update(emptyState()) : update
      states.push(next)
    })
    const recent: number[] = []
    const handler = createMicWindowHandler(() => true, recent, setState)
    const a4 = pluckedTone(440)
    handler(a4, SAMPLE_RATE)
    handler(a4, SAMPLE_RATE)
    handler(a4, SAMPLE_RATE)
    handler(a4, SAMPLE_RATE)
    handler(a4, SAMPLE_RATE)
    handler(a4, SAMPLE_RATE)
    expect(recent).toHaveLength(5)
    handler(new Float32Array(WINDOW_SIZE), SAMPLE_RATE)
    expect(recent).toHaveLength(0)
    expect(states[states.length - 1]?.frequency).toBeNull()
    handler(a4, SAMPLE_RATE)
    handler(a4, SAMPLE_RATE)
    handler(pluckedTone(82.41), SAMPLE_RATE)
    expect(recent).toHaveLength(2)
    handler(pluckedTone(110), SAMPLE_RATE)
    expect(recent).toHaveLength(0)
    expect(states[states.length - 1]?.frequency).toBeNull()
  })

  it('EC-bass-wobble keeps a low E after one jumped window', () => {
    const states: PitchState[] = []
    const setState = vi.fn((update: PitchState | ((prev: PitchState) => PitchState)) => {
      const next = typeof update === 'function' ? update(emptyState()) : update
      states.push(next)
    })
    const recent: number[] = []
    const handler = createMicWindowHandler(() => true, recent, setState)
    const low = pluckedTone(41.2)
    handler(low, SAMPLE_RATE)
    handler(low, SAMPLE_RATE)
    handler(pluckedTone(82.41), SAMPLE_RATE)
    expect(recent).toEqual([expect.closeTo(41.2, 0), expect.closeTo(41.2, 0)])
    handler(low, SAMPLE_RATE)
    expect(states[states.length - 1]?.frequency).toBeCloseTo(41.2, 0)
  })
})

it('EC-attempt-signal reports fresh accepted readings only and rejects DC, quiet hum and reference tones', () => {
  const observe = vi.fn<MicObserver>()
  const handler = createMicWindowHandler(() => true, [], vi.fn(), observe)
  handler(new Float32Array(WINDOW_SIZE).fill(0.2), SAMPLE_RATE)
  const sine = (hz: number, gain: number) =>
    Float32Array.from(
      { length: WINDOW_SIZE },
      (_, i) => gain * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE),
    )
  handler(sine(40, 0.003), SAMPLE_RATE)
  handler(sine(10000, 0.5), SAMPLE_RATE)
  for (let i = 0; i < 3; i++) handler(pluckedTone(110), SAMPLE_RATE)
  handler(pluckedTone(440), SAMPLE_RATE)
  vi.spyOn(pitchGate, 'isPitchDetectionSuppressed').mockReturnValue(true)
  handler(pluckedTone(110), SAMPLE_RATE)
  expect(observe.mock.calls.map(([value]) => value)).toEqual([
    { kind: 'frame', signal: false, frequency: null },
    { kind: 'frame', signal: false, frequency: null },
    { kind: 'frame', signal: true, frequency: null },
    { kind: 'frame', signal: true, frequency: null },
    { kind: 'frame', signal: true, frequency: null },
    { kind: 'frame', signal: true, frequency: expect.closeTo(110, 0) },
    { kind: 'frame', signal: true, frequency: null },
    { kind: 'frame', signal: false, frequency: null },
  ])
})

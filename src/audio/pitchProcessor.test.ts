import { noise } from '../test/recordingConditions'
import { afterEach, expect, it, vi } from 'vitest'
import { createPitchProcessor } from './pitchProcessor'
import { createPitchStep, type PitchWindow, type PitchResult } from './pitchStep'
import { suppressPitchDetection } from './pitchGate'
import type { MicObserver, PitchState } from './pitchState'
import { makePitchReader, loadFixture } from '../test/recording'

const rate = 44100
const tone = Float32Array.from(
  { length: 8192 },
  (_, i) => 0.2 * Math.sin((2 * Math.PI * 220 * i) / rate),
)

function port() {
  const process = createPitchStep()
  const messages: PitchWindow[] = []
  const worker = {
    onmessage: null as null | ((event: MessageEvent<PitchResult>) => void),
    onerror: null as null | (() => void),
    onmessageerror: null as null | (() => void),
    terminate: vi.fn(),
    postMessage: vi.fn((input: PitchWindow, transfer: Transferable[] = []) => {
      messages.push(structuredClone(input, { transfer }))
    }),
  }
  return {
    worker,
    reply() {
      const input = messages.shift()
      if (!input) throw new Error('Missing window')
      worker.onmessage?.(new MessageEvent('message', { data: process(input) }))
    },
  }
}

function setup(observe?: MicObserver, calibration?: () => number) {
  const channel = port()
  let state: PitchState = {
    frequency: null,
    clarity: null,
    error: null,
    status: 'listening',
  }
  vi.stubGlobal(
    'Worker',
    vi.fn(function () {
      return channel.worker
    }),
  )
  const processor = createPitchProcessor(
    (update) => {
      state = typeof update === 'function' ? update(state) : update
    },
    observe,
    calibration,
  )
  // The worklet delivers a fresh snapshot for each overlapping window.
  const push = (samples: Float32Array, hz: number) =>
    processor.pushOwned(samples.slice(), hz)
  return { ...channel, ...processor, push, state: () => state }
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('EC-attempt-signal reports fresh worker frames once, including held jumps, until Stop', () => {
  const observe = vi.fn<MicObserver>()
  const stream = setup(observe)
  for (let i = 0; i < 3; i++) {
    stream.push(tone, rate)
    stream.reply()
  }
  stream.push(tone, rate * 2)
  stream.reply()
  expect(stream.state().frequency).toBeCloseTo(220, 0)
  stream.push(tone, rate)
  stream.stop()
  stream.reply()
  expect(observe.mock.calls.map(([frame]) => frame)).toEqual([
    { kind: 'frame', signal: true, frequency: null },
    { kind: 'frame', signal: true, frequency: null },
    { kind: 'frame', signal: true, frequency: expect.closeTo(220, 0) },
    { kind: 'frame', signal: true, frequency: null },
  ])
})

it('EC-pitch-thread matches the synchronous result for every real window, including blanks', () => {
  const stream = setup()
  const read = makePitchReader()
  for (const name of [
    'guitar-e2_vl4_rr1_1',
    'bass-e2_p_rr1',
    'ukulele-A4',
    'violin-LLVln_ArcoVib_C6_f',
    'viola-805549',
    'cello-C1_1',
    'double-bass-BKCtbss_Pizz_E0_v3_rr1',
  ]) {
    const pcm = loadFixture(name + '.wav', 'recorded-strings')
    for (let end = 8192; end <= pcm.length; end += 4096) {
      const frame = pcm.slice(end - 8192, end)
      stream.push(frame, rate)
      stream.reply()
      expect(stream.state()).toEqual(read(frame))
    }
  }
  stream.stop()
})
it('EC-pitch-thread ignores responses after stop even if queued', () => {
  const stream = setup()
  stream.push(tone, rate)
  stream.reply()
  stream.push(tone, rate)
  expect(stream.state().frequency).toBeNull()
  stream.stop()
  stream.reply()
  stream.push(tone, rate)
  expect(stream.state().frequency).toBeNull()
  expect(stream.worker.terminate).toHaveBeenCalledTimes(1)
  expect(stream.worker.postMessage).toHaveBeenCalledTimes(2)
})
it('EC-worker-tone clears a published note and invalidates in-flight readings', () => {
  vi.useFakeTimers()
  const observe = vi.fn<MicObserver>()
  const s = setup(observe)
  for (let i = 0; i < 2; i++) {
    s.push(tone, rate)
    s.reply()
  }
  expect(s.state().frequency).toBeCloseTo(220, 0)
  s.push(tone, rate)
  suppressPitchDetection(10)
  s.push(tone, rate)
  vi.advanceTimersByTime(11)
  s.reply()
  expect(observe).toHaveBeenCalledTimes(3)
  expect(observe).toHaveBeenLastCalledWith({
    kind: 'frame',
    signal: false,
    frequency: null,
  })
  expect(s.state().frequency).toBeNull()
  s.stop()
})
it.each(['error', 'timeout', 'post', 'overflow', 'message'] as const)(
  'EC-worker-recover handles %s without a stuck mic',
  (reason) => {
    vi.useFakeTimers()
    vi.advanceTimersByTime(1000)
    const s = setup()
    if (reason === 'post')
      s.worker.postMessage.mockImplementationOnce(() => {
        throw new Error('blocked')
      })
    s.push(tone, rate)
    s.push(tone, rate)
    if (reason === 'error') s.worker.onerror?.()
    if (reason === 'message') s.worker.onmessageerror?.()
    if (reason === 'timeout') vi.advanceTimersByTime(1000)
    if (reason === 'overflow') for (let i = 0; i < 6; i++) s.push(tone, rate)
    expect(s.worker.terminate).toHaveBeenCalledOnce()
    expect(s.state().frequency).toBeCloseTo(220, 0)
    const state = s.state()
    s.worker.onerror?.()
    expect(s.state()).toBe(state)
    s.stop()
  },
)
it('runs synchronously if workers cannot be constructed', () => {
  const update = vi.fn()
  vi.stubGlobal('Worker', undefined)
  const s = createPitchProcessor(update)
  s.pushOwned(tone.slice(), rate)
  s.pushOwned(tone.slice(), rate)
  expect(update).toHaveBeenCalledTimes(2)
  s.stop()
})

function feed(stream: ReturnType<typeof setup>, samples: Float32Array, count = 1) {
  for (let i = 0; i < count; i++) {
    stream.push(samples, rate)
    stream.reply()
  }
  return stream.state()
}

const faint = tone.map((v) => v / 1000)
const mixed = tone.map(
  (v, i) =>
    v +
    0.2 * Math.sin((2 * Math.PI * (146.83 + (18 * i) / rate) * i) / rate) +
    0.17 * Math.sin((2 * Math.PI * 246.94 * i) / rate),
)
const hiss = noise(8192, -27)

it.each([
  ['quiet', faint],
  ['noise', hiss],
  ['unclear', mixed],
] as const)(
  'EC-input-help waits for sustained %s input and clears on a candidate',
  (kind, samples) => {
    const s = setup()
    expect(feed(s, samples, 5).advice).toBeUndefined()
    const first = feed(s, samples)
    expect(first.frequency).toBeNull()
    expect(first.advice).toBe(kind)
    expect(first.readingId).toBeUndefined()
    expect(feed(s, samples)).toBe(first)
    expect(feed(s, tone).advice).toBeUndefined()
    const confirmed = feed(s, tone)
    expect(confirmed.frequency).toBeCloseTo(220, 0)
    expect(confirmed.readingId).toBe(1)
    expect(feed(s, samples, 5).advice).toBeUndefined()
    expect(feed(s, samples).readingId).toBe(2)
    s.stop()
  },
)

it('EC-help-reset stays silent on room tone, DC and short or changing input', () => {
  const s = setup()
  for (const quiet of [
    new Float32Array(8192),
    new Float32Array(8192).fill(0.1),
    noise(8192, -75),
    tone.map((v) => v / 10000),
  ]) {
    expect(feed(s, quiet, 9).advice).toBeUndefined()
  }
  expect(feed(s, faint, 5).advice).toBeUndefined()
  expect(feed(s, hiss, 5).advice).toBeUndefined()
  expect(feed(s, faint, 5).advice).toBeUndefined()
  expect(feed(s, faint).advice).toBe('quiet')
  expect(feed(s, new Float32Array(8192)).advice).toBeUndefined()
  s.stop()
})
it('EC-help-reset clears advice across suppression and worker recovery', () => {
  vi.useFakeTimers()
  vi.advanceTimersByTime(1000)
  const s = setup()
  expect(feed(s, hiss, 6).advice).toBe('noise')
  suppressPitchDetection(20)
  s.push(hiss, rate)
  expect(s.state().advice).toBeUndefined()
  vi.advanceTimersByTime(30)
  const fresh = port()
  vi.stubGlobal(
    'Worker',
    vi.fn(function () {
      return fresh.worker
    }),
  )
  expect(feed({ ...s, ...fresh }, hiss, 5).advice).toBeUndefined()
  fresh.worker.onerror?.()
  s.push(hiss, rate)
  expect(s.state().advice).toBeUndefined()
  s.stop()
})

it('EC-input-help preserves an accepted estimate even when two tones overlap', () => {
  const closePair = tone.map((v, i) => v + 0.2 * Math.sin((2 * Math.PI * 231 * i) / rate))
  const s = setup()
  const state = feed(s, closePair, 8)
  expect(state.frequency).toBeCloseTo(225.64, 1)
  expect(state.advice).toBeUndefined()
  s.stop()
})

it('EC-worker-transfer transfers the delivered buffer and can replay unacknowledged samples after detachment', () => {
  const s = setup()
  const pcm = tone.slice()
  s.pushOwned(pcm, rate)
  expect(pcm.byteLength).toBe(0)
  s.reply()
  s.push(hiss, rate)
  s.push(tone, rate)
  s.push(tone, rate)
  s.worker.onerror?.()
  expect(s.state().frequency).toBeCloseTo(220, 0)
  expect(s.state().readingId).toBe(1)
  s.stop()
})

it('EC-worker-transfer reuses replay storage without overwriting a queued window', () => {
  const s = setup()
  s.push(tone, rate)
  s.push(hiss, rate)
  s.reply()
  s.push(tone, rate)
  s.worker.onerror?.()
  expect(s.state().frequency).toBeNull()
  expect(s.state().readingId).toBeUndefined()
  s.stop()
})

it.each(['worker', 'replay'])(
  'EC-concert-band retains the calibration of each %s window',
  (path) => {
    let reference = 400
    const stream = setup(undefined, () => reference)
    const c0 = reference * 2 ** ((12 - 69) / 12)
    const samples = Float32Array.from(
      { length: 8192 },
      (_, i) => 0.4 * Math.sin((2 * Math.PI * c0 * i) / rate),
    )
    for (let i = 0; i < 3; i++) stream.push(samples, rate)
    reference = 440
    if (path === 'worker') {
      for (let i = 0; i < 3; i++) stream.reply()
    } else {
      stream.worker.onerror?.()
    }
    expect(stream.state().frequency).toBeCloseTo(c0, 0)
    stream.push(samples, rate)
    if (path === 'worker') stream.reply()
    expect(stream.state().frequency).toBeNull()
    stream.stop()
  },
)

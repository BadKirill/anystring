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
    postMessage: vi.fn((input: PitchWindow) => {
      messages.push(input)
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

function setup(observe?: MicObserver) {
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
  const processor = createPitchProcessor((update) => {
    state = typeof update === 'function' ? update(state) : update
  }, observe)
  return { ...channel, ...processor, state: () => state }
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
  s.push(tone, rate)
  s.push(tone, rate)
  expect(update).toHaveBeenCalledTimes(2)
  s.stop()
})

interface CaptureProcessor {
  port: { onmessage?: (event: MessageEvent<unknown>) => void }
  process: (
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    params: Record<string, Float32Array>,
  ) => boolean
}

const harness = vi.hoisted(() => {
  const postMessage = vi.fn()
  class AudioWorkletProcessor {
    port = { postMessage }
  }
  const registered = new Map<string, new () => CaptureProcessor>()
  vi.stubGlobal('AudioWorkletProcessor', AudioWorkletProcessor)
  vi.stubGlobal('registerProcessor', (name: string, ctor: new () => CaptureProcessor) => {
    registered.set(name, ctor)
  })
  return { postMessage, registered }
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { loadFixture, makePitchReader, SAMPLE_RATE } from '../test/recording'
import { level, noise } from '../test/recordingConditions'
import { clips, suites } from '../test/recordingCorpus'
import './capture-processor'

const WINDOW_SIZE = 8192
const POST_INTERVAL = 4096

beforeEach(() => {
  vi.stubGlobal('sampleRate', 48000)
  harness.postMessage.mockReset()
})

function makeProcessor(): CaptureProcessor {
  const Ctor = harness.registered.get('capture-processor')
  if (!Ctor) throw new Error('capture-processor was not registered')
  return new Ctor()
}

describe('capture-processor', () => {
  afterEach(() => {
    harness.postMessage.mockReset()
  })

  it('EC-window-snapshot reuses worklet storage with independent overlapping messages', () => {
    const processor = makeProcessor()
    const received: Float32Array[] = []
    const buffers = new Set<ArrayBufferLike>()
    harness.postMessage.mockImplementation(
      (frame: Float32Array, transfer?: Transferable[]) => {
        buffers.add(frame.buffer)
        received.push(new Float32Array(structuredClone(frame, { transfer })))
      },
    )
    const pcm = Float32Array.from({ length: WINDOW_SIZE * 2 }, (_, i) => i)
    for (let i = 0; i < pcm.length; i += 128) {
      processor.process([[pcm.subarray(i, i + 128)]], [], {})
    }
    expect(received).toHaveLength(3)
    expect(buffers.size).toBe(1)
    received.forEach((snapshot, i) => {
      expect(snapshot).toEqual(
        pcm.slice(i * POST_INTERVAL, i * POST_INTERVAL + WINDOW_SIZE),
      )
    })
  })

  it('keeps sample order across uneven blocks and a full ring replacement', () => {
    const processor = makeProcessor()
    const pcm = Float32Array.from({ length: WINDOW_SIZE * 3 }, (_, i) => i)
    const append = (start: number, end: number) =>
      processor.process([[pcm.subarray(start, end)]], [], {})
    append(0, 8100)
    append(8100, 8228)
    expect(harness.postMessage.mock.calls[0]?.[0]).toEqual(pcm.slice(36, 8228))
    append(8228, pcm.length)
    expect(harness.postMessage.mock.calls[1]?.[0]).toEqual(pcm.slice(-WINDOW_SIZE))
  })

  it('registers an 8192-sample capture processor that posts overlapping windows', () => {
    const processor = makeProcessor()
    const silent = processor.process([[]], [], {})
    expect(silent).toBe(true)
    expect(harness.postMessage).not.toHaveBeenCalled()

    const first = new Float32Array(POST_INTERVAL)
    first[0] = 0.5
    processor.process([[first]], [], {})
    expect(harness.postMessage).not.toHaveBeenCalled()

    const second = new Float32Array(POST_INTERVAL)
    second[1] = 0.25
    processor.process([[second]], [], {})
    expect(harness.postMessage).toHaveBeenCalledTimes(1)
    const window = harness.postMessage.mock.calls[0]?.[0] as Float32Array
    expect(window).toHaveLength(WINDOW_SIZE)
    expect(window[0]).toBe(0.5)
    expect(window[POST_INTERVAL + 1]).toBe(0.25)

    const third = new Float32Array(POST_INTERVAL)
    processor.process([[third]], [], {})
    expect(harness.postMessage).toHaveBeenCalledTimes(2)
  })
})

it('EC-worklet-finish stays alive through silence but retires on the final quantum', () => {
  const Ctor = harness.registered.get('capture-processor')
  if (!Ctor) throw new Error('Missing capture processor')
  const processor = new Ctor()
  harness.postMessage.mockClear()
  processor.port.onmessage?.(new MessageEvent('message', { data: 'unrelated' }))
  expect(processor.process([[]], [], {})).toBe(true)
  processor.port.onmessage?.(new MessageEvent('message', { data: 'stop' }))
  expect(harness.postMessage).not.toHaveBeenCalled()
  expect(processor.process([[new Float32Array(WINDOW_SIZE)]], [], {})).toBe(false)
  expect(harness.postMessage).toHaveBeenCalledExactlyOnceWith('stopped')
})

function capture(rate: number) {
  vi.stubGlobal('sampleRate', rate)
  const node = makeProcessor()
  const hop = (samples: Float32Array) => node.process([[samples]], [], {})
  const messages: (Float32Array | string)[] = []
  harness.postMessage.mockImplementation((value: Float32Array | string) => {
    messages.push(typeof value === 'string' ? value : value.slice())
  })
  const quiet = (count: number, level = 0) => {
    const hiss = Float32Array.from({ length: POST_INTERVAL }, (_, i) =>
      i % 2 ? level : -level,
    )
    for (let i = 0; i < count; i++) hop(hiss)
    return hiss
  }
  return { node, hop, quiet, messages }
}

it.each([8000, 16000, 44100, 48000, 96000])(
  'EC-idle-cadence bounds the gap at %i Hz and can still stop',
  (rate) => {
    const { node, quiet, messages } = capture(rate)
    const start = Math.max(6, Math.ceil((rate * 2) / POST_INTERVAL))
    quiet(start)
    expect(messages).toHaveLength(start - 1)
    quiet(1)
    expect(messages).toContain('idle')
    messages.length = 0
    const second = Math.ceil(rate / POST_INTERVAL)
    for (let i = 0; i < 5; i++) {
      quiet(second)
      expect(messages.length).toBeGreaterThan(0)
      expect(messages.length).toBeLessThan(second)
      if (rate >= 44100)
        expect(messages.length).toBeLessThanOrEqual(Math.ceil(second * 0.3))
      messages.length = 0
    }
    node.port.onmessage?.(new MessageEvent('message', { data: 'stop' }))
    expect(node.process([[]], [], {})).toBe(false)
    expect(messages).toEqual(['stopped'])
  },
)

it('EC-idle-wake keeps the first attack at the same sample, including the quiet half', () => {
  const { hop, quiet, messages } = capture(48000)
  const previous = quiet(36, 0.000025)
  expect(messages).toContain('idle')
  messages.length = 0
  const attack = new Float32Array(POST_INTERVAL)
  attack[POST_INTERVAL - 1] = 0.01
  hop(attack)
  expect(messages).toEqual(['active', new Float32Array([...previous, ...attack])])
  quiet(4)
  expect(messages).toHaveLength(6)
})

it('EC-idle-wake keeps DC resets, invalid input and the five noise learning windows visible', () => {
  const { hop, quiet, messages } = capture(48000)
  quiet(32)
  messages.length = 0
  quiet(6, 0.00002)
  expect(messages).toHaveLength(7)
  expect(messages[0]).toBe('active')
  quiet(32, 0.00002)
  messages.length = 0
  quiet(2)
  expect(messages).toContain('active')
  quiet(32)
  messages.length = 0
  hop(new Float32Array(POST_INTERVAL).fill(Number.NaN))
  expect(messages[0]).toBe('active')
})

it('EC-idle-wake retrains the worker after a preview even during sustained quiet', () => {
  const { node, quiet, messages } = capture(48000)
  quiet(32, 0.000025)
  messages.length = 0
  node.port.onmessage?.(new MessageEvent('message', { data: { previewMs: 3000 } }))
  quiet(41, 0.000025)
  expect(messages.filter((m) => m instanceof Float32Array)).toHaveLength(41)
  quiet(40, 0.000025)
  expect(messages.filter((m) => m === 'active')).toHaveLength(1)
  expect(messages).toContain('idle')
})

// Compare at the very same hop, including missing readings and muted attacks.
// Cover the actual worklet in addition to the direct detector benchmarks.
const recordings = [
  ...clips.map(([name]) => name),
  ...suites.flatMap(({ instrument, takes }) =>
    takes.map(([name]) => instrument + '-' + name),
  ),
]

it.each(recordings)(
  'EC-idle-wake matches a full-rate reader on each hop of quiet %s',
  (name) => {
    const reference = makePitchReader()
    const reduced = makePitchReader()
    const { hop, messages } = capture(SAMPLE_RATE)
    const lead = noise(32 * POST_INTERVAL, -94)
    const take = level(loadFixture(name + '.wav', 'recorded-strings'), -72)
    const pcm = new Float32Array(lead.length + take.length)
    pcm.set(lead)
    pcm.set(take, lead.length)
    let idle = false
    for (let end = POST_INTERVAL; end <= pcm.length; end += POST_INTERVAL) {
      hop(pcm.subarray(end - POST_INTERVAL, end))
      if (end < WINDOW_SIZE) continue
      const expected = reference(pcm.subarray(end - WINDOW_SIZE, end))
      if (messages.includes('idle')) idle = true
      const last = messages[messages.length - 1]
      const actual = last instanceof Float32Array ? reduced(last) : undefined
      if (end > lead.length) expect(actual?.frequency ?? null).toEqual(expected.frequency)
      else expect(actual?.frequency ?? null).toBeNull()
      messages.length = 0
    }
    expect(idle).toBe(true)
  },
)

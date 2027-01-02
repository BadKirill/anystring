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

import { afterEach, describe, expect, it, vi } from 'vitest'

import './capture-processor'

const WINDOW_SIZE = 8192
const POST_INTERVAL = 4096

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

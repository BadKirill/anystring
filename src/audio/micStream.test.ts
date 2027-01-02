import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { installAppResumeHandlers } from './appResume'
import { usePitch } from './usePitch'

import { MicStreamError, startMicSession } from './micStream'
import {
  FakeAudioContext,
  FakeMediaStreamSource,
  FakeAudioWorkletNode,
  fakeStream,
  fakeTrack,
} from '../test/fakeAudioContext'

vi.mock('./capture-processor.ts?worker&url', () => ({
  default: '/capture-processor.js',
}))

function stubDevices(getUserMedia: () => Promise<MediaStream>): void {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  })
}

function stubAudio(context: FakeAudioContext): FakeAudioWorkletNode[] {
  const nodes: FakeAudioWorkletNode[] = []
  class BoundAudioContext {
    constructor() {
      return context
    }
  }
  vi.stubGlobal('AudioContext', BoundAudioContext)
  vi.stubGlobal(
    'AudioWorkletNode',
    class extends FakeAudioWorkletNode {
      constructor() {
        super()
        nodes.push(this)
      }
    },
  )
  return nodes
}

describe('startMicSession', () => {
  it('opens a worklet session with processing filters disabled', async () => {
    const stream = fakeStream()
    const getUserMedia = vi.fn(async () => stream)
    stubDevices(getUserMedia)
    const context = new FakeAudioContext()
    const nodes = stubAudio(context)
    const onWindow = vi.fn()
    const session = await startMicSession(onWindow)
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
    expect(context.audioWorklet.addModule).toHaveBeenCalledWith('/capture-processor.js')
    const samples = new Float32Array([0.1, 0.2])
    nodes[0]?.port.onmessage?.({ data: samples } as MessageEvent<Float32Array>)
    expect(onWindow).toHaveBeenCalledWith(samples, 48000, false)
    session.stop()
    expect(stream.getTracks()[0]?.stop).toHaveBeenCalled()
    expect(context.close).toHaveBeenCalled()
  })

  it('closes the context and releases every track if the worklet fails', async () => {
    const stream = fakeStream([fakeTrack(), fakeTrack()])
    const context = new FakeAudioContext()
    stubDevices(async () => stream)
    stubAudio(context)
    context.audioWorklet.addModule.mockRejectedValueOnce(new Error('worklet unavailable'))

    await expect(startMicSession(vi.fn())).rejects.toThrow('worklet unavailable')
    for (const track of stream.getTracks()) expect(track.stop).toHaveBeenCalledTimes(1)
    expect(context.close).toHaveBeenCalledTimes(1)
  })

  it('fails and releases capture if the audio context never runs', async () => {
    const track = fakeTrack()
    const context = new FakeAudioContext()
    context.state = 'suspended'
    context.resume.mockResolvedValueOnce(undefined)
    stubDevices(async () => fakeStream([track]))
    stubAudio(context)

    await expect(startMicSession(vi.fn())).rejects.toMatchObject({
      reason: 'unavailable',
    })
    expect(track.stop).toHaveBeenCalledTimes(1)
    expect(context.close).toHaveBeenCalledTimes(1)
    expect(context.audioWorklet.addModule).not.toHaveBeenCalled()
  })

  it('EC-security-denied EC-not-readable maps getUserMedia errors onto tuner reasons', async () => {
    stubDevices(async () => {
      throw new DOMException('denied', 'NotAllowedError')
    })
    await expect(startMicSession(vi.fn())).rejects.toMatchObject({
      reason: 'permission-denied',
    })
    stubDevices(async () => {
      throw new DOMException('blocked', 'SecurityError')
    })
    await expect(startMicSession(vi.fn())).rejects.toMatchObject({
      reason: 'permission-denied',
    })
    stubDevices(async () => {
      throw new DOMException('none', 'NotFoundError')
    })
    await expect(startMicSession(vi.fn())).rejects.toMatchObject({
      reason: 'no-microphone',
    })
    stubDevices(async () => {
      throw new DOMException('range', 'OverconstrainedError')
    })
    await expect(startMicSession(vi.fn())).rejects.toMatchObject({
      reason: 'no-microphone',
    })
    stubDevices(async () => {
      throw new DOMException('busy', 'NotReadableError')
    })
    await expect(startMicSession(vi.fn())).rejects.toMatchObject({
      issue: 'busy',
      reason: 'unavailable',
    })
    stubDevices(async () => {
      throw new Error('boom')
    })
    await expect(startMicSession(vi.fn())).rejects.toBeInstanceOf(MicStreamError)
  })

  it('EC-hidden-ended refuses to resume when tracks are dead and notifies on ended', async () => {
    const track = fakeTrack()
    const stream = fakeStream([track])
    stubDevices(async () => stream)
    const context = new FakeAudioContext()
    stubAudio(context)
    const onLost = vi.fn()
    const session = await startMicSession(vi.fn(), onLost)
    track.readyState = 'ended'
    await expect(session.resume()).resolves.toBe(false)
    track.readyState = 'live'
    await expect(session.resume()).resolves.toBe(true)
    track.emit('ended')
    expect(onLost).toHaveBeenCalledTimes(1)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    })
    track.emit('ended')
    expect(onLost).toHaveBeenCalledTimes(1)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    session.stop()
  })

  it('treats a visible suspended context as a lost stream', async () => {
    const stream = fakeStream()
    stubDevices(async () => stream)
    const context = new FakeAudioContext()
    stubAudio(context)
    const onLost = vi.fn()
    const session = await startMicSession(vi.fn(), onLost)
    context.resume.mockImplementation(async () => {
      context.state = 'suspended'
    })
    context.emitState('suspended')
    await vi.waitFor(() => {
      expect(onLost).toHaveBeenCalled()
    })
    session.stop()
  })

  it('does not treat a background suspend as a lost stream', async () => {
    const stream = fakeStream()
    stubDevices(async () => stream)
    const context = new FakeAudioContext()
    stubAudio(context)
    const onLost = vi.fn()
    const session = await startMicSession(vi.fn(), onLost)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    })
    context.emitState('suspended')
    await Promise.resolve()
    expect(onLost).not.toHaveBeenCalled()
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    session.stop()
  })
})

async function returnAfter(ms: number): Promise<void> {
  let now = Date.now()
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  let hidden = true
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (hidden ? 'hidden' : 'visible'),
  })
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
    now += ms
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

describe('capture lifetime', () => {
  it('EC-capture-replay requests one physical stream across StrictMode replay', async () => {
    const track = fakeTrack()
    const open = vi.fn(async () => fakeStream([track]))
    stubDevices(open)
    const context = new FakeAudioContext()
    stubAudio(context)
    const view = renderHook(usePitch, { wrapper: StrictMode })
    await waitFor(() => expect(view.result.current.status).toBe('listening'))
    expect(open).toHaveBeenCalledTimes(1)
    expect(context.close).not.toHaveBeenCalled()
    view.unmount()
    expect(track.stop).toHaveBeenCalledTimes(1)
    expect(context.close).toHaveBeenCalledTimes(1)
  })

  it.each([1_000, 60_000])(
    'EC-capture-prompt waits for permission on a %d ms return and stops a late grant',
    async (ms) => {
      installAppResumeHandlers()
      const track = fakeTrack()
      let grant: () => void = () => {
        throw new Error('no permission request')
      }
      const open = vi.fn(
        () =>
          new Promise<MediaStream>((resolve) => {
            grant = () => resolve(fakeStream([track]))
          }),
      )
      stubDevices(open)
      const context = new FakeAudioContext()
      stubAudio(context)
      const view = renderHook(usePitch)
      await waitFor(() => expect(open).toHaveBeenCalledTimes(1))
      await returnAfter(ms)
      expect(open).toHaveBeenCalledTimes(1)
      view.unmount()
      await act(async () => grant())
      expect(track.stop).toHaveBeenCalledTimes(1)
      expect(context.audioWorklet.addModule).not.toHaveBeenCalled()
    },
  )

  it('EC-capture-cancel releases resources while the worklet module is pending', async () => {
    const track = fakeTrack()
    stubDevices(async () => fakeStream([track]))
    const context = new FakeAudioContext()
    stubAudio(context)
    let loaded: () => void = () => {
      throw new Error('no module requested')
    }
    context.audioWorklet.addModule.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          loaded = () => resolve(undefined)
        }),
    )
    const view = renderHook(usePitch)
    await waitFor(() => expect(context.audioWorklet.addModule).toHaveBeenCalledTimes(1))
    act(() => view.result.current.stop())
    expect(track.stop).toHaveBeenCalledTimes(1)
    expect(context.close).toHaveBeenCalledTimes(1)
    await act(async () => loaded())
    expect(context.createMediaStreamSource).not.toHaveBeenCalled()
    expect(track.stop).toHaveBeenCalledTimes(1)
    expect(view.result.current.status).toBe('idle')
  })

  it('EC-capture-stalled replaces a stale pending worklet after a long absence', async () => {
    installAppResumeHandlers()
    const oldTrack = fakeTrack()
    const freshTrack = fakeTrack()
    const open = vi
      .fn(async () => fakeStream([freshTrack]))
      .mockResolvedValueOnce(fakeStream([oldTrack]))
    stubDevices(open)
    const first = new FakeAudioContext()
    first.audioWorklet.addModule.mockImplementationOnce(
      () => new Promise<undefined>(() => undefined),
    )
    stubAudio(first)
    const view = renderHook(usePitch)
    await waitFor(() => expect(first.audioWorklet.addModule).toHaveBeenCalledTimes(1))
    const next = new FakeAudioContext()
    stubAudio(next)
    await returnAfter(60_000)
    expect(open).toHaveBeenCalledTimes(2)
    expect(oldTrack.stop).toHaveBeenCalledTimes(1)
    expect(first.close).toHaveBeenCalledTimes(1)
    expect(view.result.current.status).toBe('listening')
    expect(freshTrack.stop).not.toHaveBeenCalled()
    view.unmount()
    expect(freshTrack.stop).toHaveBeenCalledTimes(1)
  })

  it.each(['visible', 'hidden'])(
    'EC-worklet-suspended detaches input before retiring a %s suspended graph',
    async (visibility) => {
      const track = fakeTrack()
      const context = new FakeAudioContext()
      stubDevices(async () => fakeStream([track]))
      const source = new FakeMediaStreamSource()
      context.createMediaStreamSource.mockReturnValueOnce(source)
      const nodes = stubAudio(context)
      const session = await startMicSession(vi.fn())
      const port = nodes[0]?.port
      if (!port) throw new Error('Missing capture graph')
      const state = vi
        .spyOn(document, 'visibilityState', 'get')
        .mockReturnValue(visibility === 'hidden' ? 'hidden' : 'visible')
      try {
        context.state = 'suspended'
        session.stop()
        if (visibility === 'visible') {
          expect(context.resume).toHaveBeenCalledOnce()
          expect(track.stop).toHaveBeenCalledBefore(context.resume)
          expect(source.disconnect).toHaveBeenCalledBefore(context.resume)
          expect(port.postMessage).toHaveBeenCalledExactlyOnceWith('stop')
        } else {
          expect(context.resume).not.toHaveBeenCalled()
        }
        expect(port.close).toHaveBeenCalledOnce()
        expect(context.close).toHaveBeenCalledOnce()
      } finally {
        state.mockRestore()
      }
    },
  )

  it.each(['ack', 'timeout', 'exception'])(
    'EC-worklet-retire releases the mic before awaiting worklet %s',
    async (outcome) => {
      vi.useFakeTimers()
      try {
        const track = fakeTrack()
        stubDevices(async () => fakeStream([track]))
        const context = new FakeAudioContext()
        const nodes = stubAudio(context)
        const receive = vi.fn()
        const session = await startMicSession(receive)
        const port = nodes[0]?.port
        if (!port) throw new Error('Missing port')
        port.postMessage.mockImplementation(() => {
          if (outcome === 'exception') throw new DOMException('Port lost')
        })
        session.stop()
        expect(track.stop).toHaveBeenCalledOnce()
        expect(port.postMessage).toHaveBeenCalledExactlyOnceWith('stop')
        if (outcome !== 'exception') {
          port.onmessage?.(new MessageEvent('message', { data: new Float32Array([1]) }))
          expect(receive).not.toHaveBeenCalled()
          expect(context.close).not.toHaveBeenCalled()
          if (outcome === 'ack')
            port.onmessage?.(new MessageEvent('message', { data: 'stopped' }))
          else vi.advanceTimersByTime(200)
        }
        expect(port.onmessage).toBeNull()
        expect(port.close).toHaveBeenCalledOnce()
        expect(context.close).toHaveBeenCalledOnce()
        expect(vi.getTimerCount()).toBe(0)
      } finally {
        vi.useRealTimers()
      }
    },
  )

  it('EC-capture-ports closes every port and detaches lost handlers on repeated start and stop', async () => {
    for (let i = 0; i < 25; i += 1) {
      const track = fakeTrack()
      const context = new FakeAudioContext()
      const nodes = stubAudio(context)
      stubDevices(async () => fakeStream([track]))
      const lost = vi.fn()
      const session = await startMicSession(vi.fn(), lost)
      session.stop()
      session.stop()
      track.emit('ended')
      context.emitState('suspended')
      expect(nodes[0]?.port.onmessage).toBeNull()
      expect(nodes[0]?.port.close).toHaveBeenCalledTimes(1)
      expect(context.close).toHaveBeenCalledTimes(1)
      expect(track.stop).toHaveBeenCalledTimes(1)
      expect(context.resume).not.toHaveBeenCalled()
      expect(lost).not.toHaveBeenCalled()
    }
  })

  it('EC-capture-ended rejects a track that ended while its worklet was loading', async () => {
    const track = fakeTrack()
    stubDevices(async () => fakeStream([track]))
    const context = new FakeAudioContext()
    context.audioWorklet.addModule.mockImplementationOnce(async () => {
      track.readyState = 'ended'
      return undefined
    })
    stubAudio(context)
    await expect(startMicSession(vi.fn())).rejects.toMatchObject({
      reason: 'unavailable',
    })
    expect(context.createMediaStreamSource).not.toHaveBeenCalled()
    expect(context.close).toHaveBeenCalledTimes(1)
    expect(track.stop).toHaveBeenCalledTimes(1)
  })

  it('drops a pending suspend notification after stop', async () => {
    stubDevices(async () => fakeStream())
    const context = new FakeAudioContext()
    stubAudio(context)
    const lost = vi.fn()
    const session = await startMicSession(vi.fn(), lost)
    context.emitState('closed')
    session.stop()
    await Promise.resolve()
    expect(lost).not.toHaveBeenCalled()
  })

  it('EC-capture-closed recovers when the active audio context closes unexpectedly', async () => {
    stubDevices(async () => fakeStream())
    const context = new FakeAudioContext()
    stubAudio(context)
    const lost = vi.fn()
    const session = await startMicSession(vi.fn(), lost)
    context.emitState('closed')
    await Promise.resolve()
    expect(lost).toHaveBeenCalledTimes(1)
    session.stop()
    expect(context.close).not.toHaveBeenCalled()
  })
})

it.each([false, true])(
  'EC-release-tracks unlinks every ended track, startup failure=%s',
  async (failure) => {
    const tracks = [fakeTrack(), fakeTrack()]
    const stream = fakeStream(tracks)
    const remove = vi.fn()
    stream.removeTrack = remove
    stubDevices(async () => stream)
    const context = new FakeAudioContext()
    stubAudio(context)
    if (failure) context.audioWorklet.addModule.mockRejectedValueOnce(new Error('failed'))
    const session = startMicSession(vi.fn())
    if (failure) await expect(session).rejects.toThrow('failed')
    else (await session).stop()
    expect(remove).toHaveBeenCalledTimes(2)
    for (const track of tracks) {
      expect(track.stop).toHaveBeenCalledExactlyOnceWith()
      expect(remove).toHaveBeenCalledWith(track)
    }
  },
)

it('EC-route-mute detects a muted input that keeps posting zeros, ignores brief handovers and Stop', async () => {
  vi.useFakeTimers()
  try {
    const track = fakeTrack()
    stubDevices(async () => fakeStream([track]))
    const nodes = stubAudio(new FakeAudioContext())
    const lost = vi.fn()
    const session = await startMicSession(vi.fn(), lost)
    const mute = (muted: boolean) => {
      track.muted = muted
      track.emit(muted ? 'mute' : 'unmute')
    }
    mute(true)
    await vi.advanceTimersByTimeAsync(1900)
    mute(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(lost).not.toHaveBeenCalled()
    mute(true)
    nodes[0]?.port.onmessage?.(
      new MessageEvent('message', { data: new Float32Array(8192) }),
    )
    await vi.advanceTimersByTimeAsync(2000)
    expect(lost).toHaveBeenCalledTimes(1)
    mute(false)
    mute(true)
    session.stop()
    await vi.advanceTimersByTimeAsync(3000)
    expect(lost).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})

it('EC-idle-wake forwards only cadence transitions to the observer and removes the preview watch on Stop', async () => {
  const { suppressPitchDetection } = await import('./pitchGate')
  const { createMicRequest } = await import('./micStream')
  const request = createMicRequest()
  const activity = vi.fn()
  request.activity = activity
  const window = vi.fn()
  const nodes = stubAudio(new FakeAudioContext())
  stubDevices(async () => fakeStream())
  const session = await startMicSession(window, undefined, request)
  const port = nodes[0]?.port
  port?.onmessage?.(new MessageEvent('message', { data: 'idle' }))
  expect(window).not.toHaveBeenCalled()
  expect(activity).toHaveBeenCalledExactlyOnceWith('idle')
  const cancel = suppressPitchDetection(2800)
  cancel()
  session.stop()
  suppressPitchDetection(800)()
  expect(port?.postMessage.mock.calls).toEqual([[{ previewMs: 2800 }], ['stop']])
})

it('EC-route-mute marks muted windows separately from valid silence, even on a replacement track', async () => {
  const track = fakeTrack({ muted: true })
  const nodes = stubAudio(new FakeAudioContext())
  stubDevices(async () => fakeStream([track]))
  const onWindow = vi.fn()
  const session = await startMicSession(onWindow)
  const samples = new Float32Array(8192)
  const post = () =>
    nodes[0]?.port.onmessage?.(new MessageEvent('message', { data: samples }))
  try {
    post()
    expect(onWindow).toHaveBeenLastCalledWith(samples, 48000, true)
    track.muted = false
    track.emit('unmute')
    post()
    expect(onWindow).toHaveBeenLastCalledWith(samples, 48000, false)
  } finally {
    session.stop()
  }
})

it('EC-webkit-clock attaches only to a connected graph and detaches on its first Stop', async () => {
  const audioSession = await import('../platform/audioSession')
  const detach = vi.fn()
  const watch = vi.spyOn(audioSession, 'watchCaptureVisibility').mockReturnValue(detach)
  stubDevices(async () => fakeStream())
  const context = new FakeAudioContext()
  stubAudio(context)
  context.audioWorklet.addModule.mockRejectedValueOnce(new Error('closed'))
  await expect(startMicSession(vi.fn())).rejects.toThrow('closed')
  expect(watch).not.toHaveBeenCalled()
  stubAudio(new FakeAudioContext())
  const session = await startMicSession(vi.fn())
  expect(watch).toHaveBeenCalledTimes(1)
  session.stop()
  session.stop()
  expect(detach).toHaveBeenCalledTimes(1)
})

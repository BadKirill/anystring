import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { installAppResumeHandlers } from '../audio/appResume'
import { MicStreamError, startMicSession, type MicSession } from '../audio/micStream'
import * as pitchGate from '../audio/pitchGate'
import type { AnalyticsEvent } from '../core/analytics'
import { acceptPrivacyNotice } from '../storage/privacyNotice'
import { setAnalyticsEnabled } from '../storage/telemetryStore'
import { useTunerState } from './appState'
import { useUsageTelemetry } from './useUsageTelemetry'

vi.mock('../audio/micStream', async (load) => ({
  ...(await load<typeof import('../audio/micStream')>()),
  startMicSession: vi.fn(),
}))

const stream = vi.mocked(startMicSession)
const silent = new Float32Array(8192)
const blank = () => ({
  sampleRate: 48000,
  stop: vi.fn(),
  resume: vi.fn(async () => true),
})
const tick = async (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
function visibility(value: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value })
  document.dispatchEvent(new Event('visibilitychange'))
}

async function mount() {
  const events: AnalyticsEvent[] = []
  const track = (event: AnalyticsEvent) => {
    events.push(event)
  }
  const hook = renderHook(() => {
    const app = useTunerState()
    useUsageTelemetry(app, { track, platform: 'android', version: '1.2.3' })
    return app.pitch
  })
  await tick(0)
  const push = (samples = silent) => act(() => stream.mock.lastCall?.[0](samples, 48000))
  const lose = () => act(() => stream.mock.lastCall?.[1]?.())
  return {
    ...hook,
    events,
    push,
    lose,
    metrics: () => events.filter((e) => e.type === 'audio.health'),
  }
}

function metric(action: string, result: string) {
  return { type: 'audio.health', action, result, platform: 'android', version: '1.2.3' }
}

describe('capture health on a live tuner', () => {
  beforeEach(() => {
    installAppResumeHandlers()
    acceptPrivacyNotice()
    setAnalyticsEnabled(true)
    vi.useFakeTimers()
    stream.mockReset().mockImplementation(async () => blank())
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('EC-idle-report limits activity to first transitions and respects opt-out', async () => {
    const app = await mount()
    const activity = () => stream.mock.lastCall?.[2]?.activity
    const first = activity()
    for (let i = 0; i < 2; i++) {
      first?.('idle')
      first?.('active')
    }
    expect(app.metrics()).toEqual([
      metric('capture-idle', 'idle'),
      metric('capture-idle', 'active'),
    ])
    act(() => app.result.current.stop())
    setAnalyticsEnabled(false)
    act(() => app.result.current.start())
    await tick(1)
    activity()?.('idle')
    activity()?.('active')
    expect(app.metrics()).toHaveLength(2)
    app.unmount()
  })

  it('EC-route-mute cannot report recovered when a replacement is still muted', async () => {
    const app = await mount()
    app.lose()
    await tick(1)
    const frame = stream.mock.lastCall?.[0]
    for (let i = 0; i < 4; i++) {
      await tick(450)
      act(() => frame?.(silent, 48000, true))
    }
    expect(app.metrics()).toEqual([metric('capture-interruption', 'retrying')])
    app.lose()
    await tick(1)
    expect(app.metrics()).toEqual([
      metric('capture-interruption', 'retrying'),
      metric('capture-interruption', 'failed'),
    ])
    app.unmount()
  })
  it('EC-capture-interruption terminates the replacement worker when recovery is exhausted', async () => {
    const terminate = vi.fn()
    vi.stubGlobal(
      'Worker',
      vi.fn(function () {
        return { postMessage: vi.fn(), terminate }
      }),
    )
    try {
      const app = await mount()
      app.push()
      app.lose()
      await tick(1)
      expect(terminate).toHaveBeenCalledTimes(1)
      app.push()
      app.lose()
      await tick(1)
      expect(app.result.current.status).toBe('error')
      expect(terminate).toHaveBeenCalledTimes(2)
      expect(stream.mock.lastCall?.[2]?.controller.signal.aborted).toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('EC-capture-stall retries a stalled graph only once and recovers on a silent window', async () => {
    const first = blank()
    stream.mockResolvedValueOnce(first)
    const app = await mount()
    const stale = stream.mock.lastCall?.[0]
    await tick(1999)
    expect(stream).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(first.stop).toHaveBeenCalledTimes(1)
    expect(stream).toHaveBeenCalledTimes(2)
    stale?.(silent, 48000)
    expect(app.metrics()).toEqual([metric('capture-stall', 'retrying')])
    app.push()
    for (let i = 0; i < 5; i++) {
      await tick(900)
      app.push()
    }
    expect(app.result.current.status).toBe('listening')
    expect(app.metrics()).toEqual([
      metric('capture-stall', 'retrying'),
      metric('capture-stall', 'recovered'),
    ])
    expect(app.events.filter((e) => e.type === 'tuning.v2.end')).toMatchObject([
      { reason: 'interruption', outcome: 'no-signal' },
    ])
    expect(app.events.some((e) => e.type === 'tuning.v2.signal')).toBe(false)
    await tick(15000)
    expect(stream).toHaveBeenCalledTimes(2)
    expect(app.result.current).toMatchObject({
      status: 'error',
      issue: 'stalled',
      error: 'unavailable',
    })
    expect(app.metrics().pop()).toEqual(metric('capture-stall', 'failed'))
    act(() => app.result.current.start())
    await tick(2000)
    expect(stream).toHaveBeenCalledTimes(4)
  })

  it('EC-capture-interruption bounds repeated losses even if the replacement never opens', async () => {
    const app = await mount()
    let resolve: ((session: MicSession) => void) | undefined
    stream.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r
        }),
    )
    app.lose()
    await tick(1)
    expect(app.metrics()).toEqual([metric('capture-interruption', 'retrying')])
    await tick(5000)
    expect(app.result.current.status).toBe('error')
    const late = blank()
    resolve?.(late)
    await tick(10000)
    expect(late.stop).toHaveBeenCalledOnce()
    expect(stream).toHaveBeenCalledTimes(2)
    expect(app.metrics().pop()).toEqual(metric('capture-interruption', 'failed'))
  })

  it('EC-capture-interruption stops on a second loss and keeps denied retries actionable', async () => {
    const app = await mount()
    app.lose()
    await tick(1)
    app.lose()
    await tick(1)
    expect(stream).toHaveBeenCalledTimes(2)
    expect(app.result.current.status).toBe('error')
    expect(app.metrics()).toEqual([
      metric('capture-interruption', 'retrying'),
      metric('capture-interruption', 'failed'),
    ])
    act(() => app.result.current.start())
    await tick(0)
    stream.mockRejectedValueOnce(new MicStreamError('permission-denied'))
    await tick(10000)
    expect(app.result.current.error).toBe('permission-denied')
    expect(app.metrics().pop()).toEqual(metric('capture-stall', 'failed'))
    expect(stream).toHaveBeenCalledTimes(4)
  })

  it('EC-capture-background ignores hidden time and late losses until a confirmed resume', async () => {
    const app = await mount()
    await tick(1900)
    app.lose()
    visibility('hidden')
    await tick(10500)
    expect(stream).toHaveBeenCalledTimes(1)
    expect(app.metrics()).toEqual([])
    visibility('visible')
    await tick(1900)
    expect(stream).toHaveBeenCalledTimes(1)
    await tick(100)
    expect(stream).toHaveBeenCalledTimes(2)
    act(() => app.result.current.stop())
    await tick(15000)
    expect(app.result.current.status).toBe('idle')
    expect(app.metrics()).toEqual([metric('capture-stall', 'retrying')])
    act(() => app.result.current.start())
    await tick(0)
    app.unmount()
    await tick(15000)
    expect(stream).toHaveBeenCalledTimes(3)
  })

  it('EC-capture-busy distinguishes an unreadable mic without changing legacy failure or retrying', async () => {
    stream.mockRejectedValueOnce(new MicStreamError('unavailable', 'busy'))
    const app = await mount()
    await tick(15000)
    expect(app.result.current).toMatchObject({
      status: 'error',
      error: 'unavailable',
      issue: 'busy',
    })
    expect(stream).toHaveBeenCalledTimes(1)
    expect(app.metrics()).toEqual([metric('capture-busy', 'hint')])
    expect(
      app.events.filter((e) => e.type === 'tuning.v2.error' || e.type === 'mic.error'),
    ).toMatchObject([{ failure: 'unavailable' }, { failure: 'unavailable' }])
  })

  it('EC-capture-clipping requires three fresh overloaded hops, skips previews and clears on clean audio', async () => {
    const app = await mount()
    const old = new Float32Array(8192).fill(1, 0, 4096)
    const short = new Float32Array(8192).fill(-1, 4096, 4137)
    const clipped = new Float32Array(8192).fill(-1, 4096, 4138)
    for (const samples of [old, old, old, short, short, short, clipped, clipped, silent])
      app.push(samples)
    expect(app.metrics()).toEqual([])
    const preview = vi
      .spyOn(pitchGate, 'isPitchDetectionSuppressed')
      .mockReturnValue(true)
    for (let i = 0; i < 4; i++) app.push(clipped)
    preview.mockRestore()
    await tick(220)
    app.push(clipped)
    app.push(clipped)
    expect(app.result.current.issue).toBeUndefined()
    app.push(clipped)
    expect(app.result.current.issue).toBe('clipping')
    app.push(silent)
    expect(app.result.current.issue).toBeUndefined()
    for (let i = 0; i < 5; i++) app.push(clipped)
    expect(app.metrics()).toEqual([metric('capture-clipping', 'hint')])
    expect(clipped[4096]).toBe(-1)
  })

  it('EC-capture-background never turns a permission prompt into a second microphone request', async () => {
    let resolve: ((session: MicSession) => void) | undefined
    stream.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r
        }),
    )
    const app = await mount()
    visibility('hidden')
    await tick(36000)
    visibility('visible')
    await tick(6000)
    expect(stream).toHaveBeenCalledTimes(1)
    expect(app.result.current.status).toBe('starting')
    resolve?.(blank())
    await tick(0)
    expect(app.result.current.status).toBe('listening')
    expect(app.metrics()).toEqual([])
  })

  it('EC-capture-background discards partial clipping after a suspension or long gap', async () => {
    const app = await mount()
    const loud = new Float32Array(8192).fill(1)
    app.push(loud)
    app.push(loud)
    visibility('hidden')
    await tick(1000)
    visibility('visible')
    await tick(10)
    app.push(loud)
    app.push(loud)
    await tick(1000)
    app.push(loud)
    expect(app.result.current.issue).toBeUndefined()
    expect(app.metrics()).toEqual([])
  })

  it('EC-capture-stall releases every timer when a retry or live capture unmounts', async () => {
    const baseline = vi.getTimerCount()
    for (let i = 0; i < 10; i++) {
      const app = await mount()
      if (i % 2) await tick(2000)
      app.unmount()
      await tick(0)
      expect(vi.getTimerCount()).toBe(baseline)
    }
  })

  it('EC-capture-clipping keeps pitch and rejects unclamped floating-point peaks', async () => {
    const app = await mount()
    const tone = Float32Array.from(
      { length: 8192 },
      (_, i) => 1.2 * Math.sin((2 * Math.PI * 110 * i) / 48000),
    )
    for (let i = 0; i < 5; i++) app.push(tone)
    expect(app.result.current.frequency).toBeCloseTo(110, 0)
    expect(app.result.current.issue).toBeUndefined()
    const clamped = tone.map((value) => Math.max(-1, Math.min(1, value)))
    for (let i = 0; i < 5; i++) app.push(clamped)
    expect(app.result.current.frequency).toBeCloseTo(110, 0)
    expect(app.result.current.issue).toBe('clipping')
    expect(app.metrics()).toEqual([metric('capture-clipping', 'hint')])
  })

  it('EC-capture-optout keeps recovery local when consent changes', async () => {
    const app = await mount()
    await tick(2000)
    expect(app.metrics()).toEqual([metric('capture-stall', 'retrying')])
    act(() => {
      setAnalyticsEnabled(false)
    })
    app.push()
    for (let i = 0; i < 3; i++) app.push(new Float32Array(8192).fill(1))
    expect(app.result.current.issue).toBe('clipping')
    await tick(10000)
    expect(app.metrics()).toEqual([metric('capture-stall', 'retrying')])
    app.unmount()
    const without = await mount()
    await tick(10000)
    expect(without.result.current.status).toBe('error')
    expect(without.metrics()).toEqual([])
  })
})

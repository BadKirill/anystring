import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { midiToPitch, pitchToFrequency } from '../core/music'
import { DEFAULT_PREFERENCES } from '../core/preferences'
import { writePreferences } from '../storage/preferencesStore'
import * as pluck from '../core/signal/pluckedTone'
import { PLUCK_VOICES } from '../core/signal/pluckVoice'
import * as session from '../platform/audioSession'
import {
  FakeAudioContext,
  FakeBiquadFilter,
  FakeBufferSource,
  FakeGain,
} from '../test/fakeAudioContext'
import { installAppResumeHandlers } from './appResume'
import { STALE_BACKGROUND_MS } from './audioContextResume'
import * as gate from './pitchGate'
import {
  playReferencePitch,
  REFERENCE_SWITCH_FADE_S,
  resetReferenceAudio,
} from './referenceTone'

function lastValue(results: { value: unknown }[] | undefined): unknown {
  const value = results?.[results.length - 1]?.value
  if (value === undefined) {
    throw new Error('missing audio node')
  }
  return value
}

async function playBassAndUkulele(ctx: FakeAudioContext | undefined): Promise<void> {
  await playReferencePitch({ note: 'A', octave: 3 }, 'ukulele')
  await playReferencePitch({ note: 'A', octave: 3 }, 'bass')
  const calls = ctx?.createBuffer.mock.calls ?? []
  const ukuleleLength = calls[1]?.[1] ?? 0
  const bassLength = calls[2]?.[1] ?? 0
  expect(bassLength).toBeGreaterThan(ukuleleLength)
}

describe('referenceTone', () => {
  const contexts: FakeAudioContext[] = []
  let configure: (ctx: FakeAudioContext) => void

  function contextAt(index: number): FakeAudioContext {
    const ctx = contexts[index]
    if (!ctx) throw new Error('Missing reference context')
    return ctx
  }

  beforeEach(() => {
    resetReferenceAudio()
    contexts.length = 0
    configure = () => undefined
    class BoundAudioContext {
      constructor() {
        const context = new FakeAudioContext()
        configure(context)
        contexts.push(context)
        return context
      }
    }
    vi.stubGlobal('AudioContext', BoundAudioContext)
    installAppResumeHandlers()
  })

  afterEach(() => {
    resetReferenceAudio()
    vi.useRealTimers()
  })

  it('EC-highpass-bass plays a plucked buffer through a guitar-like filter chain', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    await playReferencePitch({ note: 'E', octave: 2 })
    const ctx = contexts[0]
    expect(ctx).toBeDefined()
    expect(ctx?.createBufferSource).toHaveBeenCalled()
    const source = ctx?.createBufferSource.mock.results[0]?.value as FakeBufferSource
    expect(source.started).toBe(true)
    expect(source.buffer).not.toBeNull()
    expect(ctx?.createBiquadFilter).toHaveBeenCalled()
    const highpass = ctx?.createBiquadFilter.mock.results[0]?.value as FakeBiquadFilter
    expect(highpass.type).toBe('highpass')
    expect(highpass.frequency.value).toBeLessThan(
      pitchToFrequency({ note: 'B', octave: 0 }),
    )
    await playReferencePitch({ note: 'E', octave: 2 })
    expect(ctx?.createBuffer).toHaveBeenCalledTimes(1)
    await playBassAndUkulele(ctx)
  })

  it('EC-concert-preview renders calibrated tones and never reuses a stale buffer', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const synth = vi.spyOn(pluck, 'synthesizePluck')
    const note = { note: 'A', octave: 2 } as const
    await playReferencePitch(note)
    writePreferences({ ...DEFAULT_PREFERENCES, concertPitchHz: 432 })
    await playReferencePitch(note)
    await playReferencePitch(note)
    writePreferences({ ...DEFAULT_PREFERENCES, concertPitchHz: 443 })
    await playReferencePitch(note, 'bass')
    expect(synth.mock.calls.map(([frequency]) => frequency)).toEqual([110, 108, 110.75])
  })

  it('keeps only the most recent reference buffers', async () => {
    const first = midiToPitch(36)
    for (let midi = 36; midi <= 52; midi += 1) {
      await playReferencePitch(midiToPitch(midi))
    }
    const ctx = contexts[0]
    expect(ctx?.createBuffer).toHaveBeenCalledTimes(17)
    await playReferencePitch(midiToPitch(52))
    expect(ctx?.createBuffer).toHaveBeenCalledTimes(17)
    await playReferencePitch(first)
    expect(ctx?.createBuffer).toHaveBeenCalledTimes(18)
  })

  function returnToApp(awayMs: number): void {
    window.dispatchEvent(new Event('pagehide'))
    vi.setSystemTime(Date.now() + awayMs)
    document.dispatchEvent(new Event('visibilitychange'))
  }

  it.each([1_000, STALE_BACKGROUND_MS + 10])(
    'EC-tone-return discards even a running graph after %i ms in the background',
    async (awayMs) => {
      vi.useFakeTimers()
      await playReferencePitch(midiToPitch(40))
      const first = contextAt(0)
      returnToApp(awayMs)
      await vi.advanceTimersByTimeAsync(0)
      expect(first.close).toHaveBeenCalledOnce()
      expect(contexts).toHaveLength(1)
      await playReferencePitch(midiToPitch(45))
      expect(contextAt(1).createBufferSource).toHaveBeenCalledOnce()
    },
  )

  it('does not allocate a playback graph on a return without any preview tap', async () => {
    vi.useFakeTimers()
    returnToApp(500)
    await vi.advanceTimersByTimeAsync(0)
    expect(contexts).toHaveLength(0)
  })

  it('EC-tone-idle expires the context after the last tap, even in the foreground', async () => {
    vi.useFakeTimers()
    await playReferencePitch(midiToPitch(40))
    const ctx = contextAt(0)
    ctx.currentTime = 0.1
    await vi.advanceTimersByTimeAsync(STALE_BACKGROUND_MS - 1)
    await playReferencePitch(midiToPitch(40))
    ctx.currentTime = 0.2
    await vi.advanceTimersByTimeAsync(1)
    expect(ctx.close).not.toHaveBeenCalled()
    expect(ctx.createBuffer).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(STALE_BACKGROUND_MS - 1)
    expect(ctx.close).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    await playReferencePitch(midiToPitch(40))
    expect(contextAt(1).createBuffer).toHaveBeenCalledOnce()
  })

  it('checks elapsed time on tap when an idle timer did not run', async () => {
    vi.useFakeTimers()
    await playReferencePitch(midiToPitch(40))
    vi.setSystemTime(Date.now() + STALE_BACKGROUND_MS)
    await playReferencePitch(midiToPitch(45))
    expect(contextAt(0).close).toHaveBeenCalledOnce()
    expect(contextAt(1).createBufferSource).toHaveBeenCalledOnce()
  })

  it('rebuilds a closed or unresumable context for the same tap', async () => {
    await playReferencePitch(midiToPitch(40))
    contextAt(0).state = 'closed'
    await playReferencePitch(midiToPitch(45))
    const unavailable = contextAt(1)
    unavailable.state = 'suspended'
    unavailable.resume.mockResolvedValue(undefined)
    await playReferencePitch(midiToPitch(49))
    expect(unavailable.close).toHaveBeenCalledOnce()
    expect(contextAt(2).createBufferSource).toHaveBeenCalledOnce()
  })

  it('EC-tone-activation resumes in the tap and waits for the route before starting', async () => {
    let ready: () => void = () => undefined
    const route = new Promise<void>((resolve) => {
      ready = resolve
    })
    vi.spyOn(session, 'reassertAudioSession').mockReturnValue(route)
    configure = (ctx) => {
      ctx.state = 'suspended'
    }
    const play = playReferencePitch(midiToPitch(40))
    const ctx = contextAt(0)
    expect(ctx.resume).toHaveBeenCalledOnce()
    await Promise.resolve()
    expect(ctx.createBufferSource).not.toHaveBeenCalled()
    ready()
    await play
    expect(ctx.createBufferSource).toHaveBeenCalledOnce()
    expect(session.reassertAudioSession).toHaveBeenCalledOnce()
  })

  it('EC-tone-order ignores an earlier route completion after a newer tap', async () => {
    let ready: () => void = () => undefined
    const route = new Promise<void>((resolve) => {
      ready = resolve
    })
    vi.spyOn(session, 'reassertAudioSession').mockReturnValueOnce(route)
    const stale = playReferencePitch(midiToPitch(40))
    await playReferencePitch(midiToPitch(45))
    ready()
    await stale
    expect(contexts).toHaveLength(1)
    expect(contextAt(0).createBufferSource).toHaveBeenCalledOnce()
  })

  it('ignores a late resume failure after the graph was reset', async () => {
    let reject: () => void = () => undefined
    const pending = new Promise<void>((_, fail) => {
      reject = () => fail(new Error('lost'))
    })
    configure = (ctx) => {
      ctx.state = 'suspended'
      ctx.resume.mockReturnValue(pending)
    }
    const stale = playReferencePitch(midiToPitch(40))
    await vi.waitFor(() => {
      expect(contextAt(0).resume).toHaveBeenCalled()
    })
    resetReferenceAudio()
    configure = () => undefined
    await playReferencePitch(midiToPitch(45))
    reject()
    await stale
    expect(contextAt(1).close).not.toHaveBeenCalled()
    expect(contexts).toHaveLength(2)
  })

  it('EC-tone-resume stops after one retry without muting the detector on failure', async () => {
    vi.useFakeTimers()
    const mute = vi.spyOn(gate, 'suppressPitchDetection')
    configure = (ctx) => {
      ctx.state = 'suspended'
      ctx.resume.mockRejectedValue(new Error('blocked'))
    }
    await playReferencePitch(midiToPitch(40))
    expect(contexts).toHaveLength(2)
    for (const ctx of contexts) {
      expect(ctx.resume).toHaveBeenCalledOnce()
      expect(ctx.close).toHaveBeenCalledOnce()
      expect(ctx.createBufferSource).not.toHaveBeenCalled()
    }
    expect(mute).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    configure = () => undefined
    await playReferencePitch(midiToPitch(45))
    expect(contextAt(2).createBufferSource).toHaveBeenCalledOnce()
    expect(mute).toHaveBeenCalledOnce()
  })

  it('EC-tone-clock retries a frozen running clock only once, then releases both graphs', async () => {
    vi.useFakeTimers()
    vi.advanceTimersByTime(1_000_000)
    expect(gate.isPitchDetectionSuppressed()).toBe(false)
    await playReferencePitch(midiToPitch(40))
    const first = contextAt(0)
    expect(first.createBufferSource).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(300)
    expect(first.close).toHaveBeenCalledOnce()
    const fresh = contextAt(1)
    expect(fresh.createBufferSource).toHaveBeenCalledOnce()
    expect(gate.isPitchDetectionSuppressed()).toBe(true)
    await vi.advanceTimersByTimeAsync(300)
    expect(gate.isPitchDetectionSuppressed()).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(contexts).toHaveLength(2)
    expect(fresh.close).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps the latest sound when it replaces a stalled note', async () => {
    vi.useFakeTimers()
    await playReferencePitch(midiToPitch(40))
    await vi.advanceTimersByTimeAsync(150)
    await playReferencePitch(midiToPitch(45))
    await vi.advanceTimersByTimeAsync(120)
    contextAt(0).currentTime = 0.1
    await vi.advanceTimersByTimeAsync(500)
    expect(contexts).toHaveLength(1)
    expect(contextAt(0).createBufferSource).toHaveBeenCalledTimes(2)
    expect(contextAt(0).close).not.toHaveBeenCalled()
  })

  it('does not replay a note when a delayed timer fires after its expected end', async () => {
    vi.useFakeTimers()
    await playReferencePitch(midiToPitch(40))
    vi.setSystemTime(Date.now() + 5000)
    await vi.advanceTimersByTimeAsync(500)
    expect(contexts).toHaveLength(1)
    expect(contextAt(0).close).toHaveBeenCalledOnce()
  })

  it('does not replay a stalled note after backgrounding', async () => {
    vi.useFakeTimers()
    await playReferencePitch(midiToPitch(40))
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    })
    await vi.advanceTimersByTimeAsync(500)
    expect(contexts).toHaveLength(1)
    expect(contextAt(0).close).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels a pending tap if the app becomes hidden before the route is ready', async () => {
    const play = playReferencePitch(midiToPitch(40))
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    })
    await play
    expect(contextAt(0).createBufferSource).not.toHaveBeenCalled()
    expect(contextAt(0).close).toHaveBeenCalledOnce()
  })

  it('disposes connected nodes on a start exception so the next tap can recover', async () => {
    vi.useFakeTimers()
    const badSource = new FakeBufferSource()
    badSource.start.mockImplementation(() => {
      throw new Error('device')
    })
    configure = (ctx) => {
      ctx.createBufferSource.mockReturnValueOnce(badSource)
    }
    await expect(playReferencePitch(midiToPitch(40))).rejects.toThrow('device')
    expect(badSource.disconnect).toHaveBeenCalledOnce()
    expect(contextAt(0).close).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    configure = () => undefined
    await playReferencePitch(midiToPitch(45))
    expect(contextAt(1).createBufferSource).toHaveBeenCalledOnce()
  })

  it('EC-note-switch fades the previous note out instead of cutting it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await playReferencePitch({ note: 'E', octave: 2 })
    const ctx = contexts[contexts.length - 1]
    expect(ctx).toBeDefined()
    if (!ctx) {
      return
    }
    const heldGain = lastValue(ctx.createGain.mock.results) as FakeGain
    const heldSource = lastValue(ctx.createBufferSource.mock.results) as FakeBufferSource
    ctx.currentTime = 0.4
    await playReferencePitch({ note: 'A', octave: 3 })
    const fadeEnd = 0.4 + REFERENCE_SWITCH_FADE_S
    expect(heldGain.gain.cancelScheduledValues).toHaveBeenCalledWith(0.4)
    expect(heldGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, fadeEnd)
    expect(heldSource.stop).toHaveBeenCalledWith(fadeEnd)
    expect(heldSource.disconnect).not.toHaveBeenCalled()
    const nextGain = lastValue(ctx.createGain.mock.results) as FakeGain
    const nextSource = lastValue(ctx.createBufferSource.mock.results) as FakeBufferSource
    expect(nextGain.gain.setValueAtTime).toHaveBeenCalledWith(0, 0.4)
    expect(nextGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.88, fadeEnd)
    const releaseMs = REFERENCE_SWITCH_FADE_S * 1000 + 40
    await vi.advanceTimersByTimeAsync(releaseMs)
    expect(heldSource.disconnect).toHaveBeenCalled()
    const tailMs = PLUCK_VOICES.guitar.durationS * 1000 + 80 - releaseMs
    ctx.currentTime = 0.8
    await vi.advanceTimersByTimeAsync(tailMs)
    expect(nextSource.disconnect).toHaveBeenCalled()
  })

  it('EC-note-switch-fast keeps the in-progress fade level', async () => {
    await playReferencePitch({ note: 'E', octave: 2 })
    const ctx = contexts[contexts.length - 1]
    expect(ctx).toBeDefined()
    if (!ctx) {
      return
    }
    ctx.currentTime = 0.5
    await playReferencePitch({ note: 'A', octave: 3 })
    const fading = lastValue(ctx.createGain.mock.results) as FakeGain
    const switchAt = 0.5 + REFERENCE_SWITCH_FADE_S / 5
    ctx.currentTime = switchAt
    await playReferencePitch({ note: 'D', octave: 4 })
    const full = fading.gain.linearRampToValueAtTime.mock.calls[0]?.[0]
    expect(full).toBe(0.88)
    const calls = fading.gain.setValueAtTime.mock.calls
    const released = calls[calls.length - 1]
    expect(released?.[0]).toBeCloseTo(0.88 / 5)
    expect(released?.[1]).toBe(switchAt)
  })

  it('EC-note-switch-ended still plays the next note if the previous source already stopped', async () => {
    await playReferencePitch({ note: 'E', octave: 2 })
    const ctx = contexts[contexts.length - 1]
    expect(ctx).toBeDefined()
    if (!ctx) {
      return
    }
    const heldSource = lastValue(ctx.createBufferSource.mock.results) as FakeBufferSource
    heldSource.stop.mockImplementation(() => {
      throw new DOMException('already stopped', 'InvalidStateError')
    })
    ctx.currentTime = 0.2
    await playReferencePitch({ note: 'A', octave: 4 })
    const next = lastValue(ctx.createBufferSource.mock.results) as FakeBufferSource
    expect(heldSource.stop).toHaveBeenCalled()
    expect(next.started).toBe(true)
    next.stop.mockImplementation(() => {
      throw new Error('broken')
    })
    ctx.currentTime = 0.5
    await expect(playReferencePitch({ note: 'D', octave: 3 })).rejects.toThrow('broken')
  })
})

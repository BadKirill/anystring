import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { installAppResumeHandlers } from '../audio/appResume'
import { MicStreamError, startMicSession } from '../audio/micStream'
import type { AnalyticsEvent } from '../core/analytics'
import type { AttemptEvent } from '../core/analytics/attempt'
import { pitchToMidi, MAX_OCTAVE } from '../core/music'
import { DEFAULT_PREFERENCES } from '../core/preferences'
import { writePreferences } from '../storage/preferencesStore'
import { acceptPrivacyNotice } from '../storage/privacyNotice'
import { readReviewState, setAnalyticsEnabled } from '../storage/telemetryStore'
import { useTunerState } from './appState'
import { useUsageTelemetry } from './useUsageTelemetry'

vi.mock('../audio/micStream', async (load) => ({
  ...(await load<typeof import('../audio/micStream')>()),
  startMicSession: vi.fn(),
}))

const stream = vi.mocked(startMicSession)
const fake = { stop: vi.fn(), sampleRate: 48000, resume: async () => true }
const bass = {
  id: 'private-id',
  instrument: 'bass',
  name: 'secret',
  strings: [{ pitch: { note: 'E', octave: 1 } }],
} as const

function mount(checking = { current: false }) {
  let clock = 1000
  const events: AnalyticsEvent[] = []
  const track = (event: AnalyticsEvent) => {
    events.push(event)
  }
  const hook = renderHook(() => {
    const state = useTunerState(checking.current)
    useUsageTelemetry(state, {
      track,
      now: () => clock,
      platform: 'ios',
      version: '1.2.3',
    })
    return state
  })
  const frame = (hz: number) => {
    const push = stream.mock.lastCall?.[0]
    if (!push) throw new Error('no stream')
    clock += 85
    const samples = Float32Array.from({ length: 8192 }, (_, i) =>
      Math.sin((2 * Math.PI * i * hz) / 48000),
    )
    act(() => {
      push(samples, 48000)
    })
  }
  const play = (hz: number) => {
    for (let i = 0; i < 7; i++) frame(hz)
  }
  const listening = async () => {
    await waitFor(() => expect(hook.result.current.pitch.status).toBe('listening'))
  }
  const v2 = () =>
    events.filter((e): e is AttemptEvent => e.type.startsWith('tuning.v2.'))
  return {
    ...hook,
    events,
    v2,
    frame,
    play,
    listening,
    stop: () => act(() => hook.result.current.pitch.stop()),
    start: () => act(() => hook.result.current.pitch.start()),
  }
}

function calibrate(concertPitchHz: number): void {
  act(() => writePreferences({ ...DEFAULT_PREFERENCES, concertPitchHz }))
}

describe('tuning v2 through the mic, analyzer and usage hook', () => {
  beforeEach(() => {
    installAppResumeHandlers()
    stream.mockReset().mockResolvedValue(fake)
    acceptPrivacyNotice()
    setAnalyticsEnabled(true)
  })

  it('EC-concert-edges updates the live capture band without reopening the microphone', async () => {
    const app = mount()
    await app.listening()
    act(() => app.result.current.setScreen('chromatic'))
    const top = 480 * 2 ** ((pitchToMidi({ note: 'B', octave: MAX_OCTAVE }) - 69) / 12)
    app.play(top)
    expect(app.result.current.pitch.frequency).toBeNull()
    calibrate(480)
    app.play(top)
    expect(app.result.current.analysis).toMatchObject({
      kind: 'chromatic',
      pitch: { note: 'B', octave: MAX_OCTAVE },
      direction: 'in-tune',
    })
    expect(stream).toHaveBeenCalledTimes(1)
    expect(app.v2().filter((e) => e.type === 'tuning.v2.stable')).toMatchObject([
      { calibration: 'higher' },
    ])
  })

  it('EC-concert-context rotates even inside one analytics bucket, without sending exact A4 or replaying old hits', async () => {
    const app = mount()
    await app.listening()
    app.play(110)
    expect(app.result.current.checkedStrings).toEqual([1])
    calibrate(443)
    expect(app.result.current.checkedStrings).toEqual([])
    expect(app.result.current.pitchHit).toBe(false)
    app.play(110)
    calibrate(444)
    calibrate(444)
    app.play(111)
    expect(app.result.current.checkedStrings).toEqual([1])
    act(() => app.result.current.setScreen('chromatic'))
    app.play(444)
    app.stop()
    const ends = app.v2().filter((event) => event.type === 'tuning.v2.end')
    expect(ends).toMatchObject([
      { reason: 'context', outcome: 'stable', calibration: 'standard' },
      { reason: 'context', outcome: 'off-target', calibration: 'higher' },
      { reason: 'context', outcome: 'stable', calibration: 'higher' },
      { reason: 'stop', outcome: 'stable', mode: 'chromatic', calibration: 'higher' },
    ])
    expect(new Set(ends.map((e) => e.attemptId)).size).toBe(4)
    expect(app.events.filter((e) => e.type === 'tuner.calibration')).toEqual(
      Array.from({ length: 2 }, () => ({
        type: 'tuner.calibration',
        calibration: 'higher',
        instrument: 'guitar',
        platform: 'ios',
        version: '1.2.3',
      })),
    )
    expect(app.events.filter((e) => e.type === 'session.end')).toHaveLength(1)
    expect(readReviewState().successfulSessions).toBe(1)
    expect(stream).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(app.v2())).not.toMatch(/concertPitch|frequency|Hz|:44[34][,}]/)
  })

  it('EC-concert-opt-out emits no calibration while opted out and never replays earlier changes', async () => {
    setAnalyticsEnabled(false)
    const app = mount()
    await app.listening()
    calibrate(432)
    expect(app.v2()).toEqual([])
    setAnalyticsEnabled(true)
    expect(app.v2()[0]).toMatchObject({ origin: 'consent', calibration: 'lower' })
    calibrate(440)
    setAnalyticsEnabled(false)
    calibrate(480)
    expect(app.events.filter((e) => e.type === 'tuner.calibration')).toMatchObject([
      { calibration: 'standard' },
    ])
  })

  it('EC-capo-attribution attributes automatic removal to the previous instrument', async () => {
    const app = mount()
    await app.listening()
    act(() => app.result.current.capo?.change(2))
    act(() => app.result.current.selectTuning({ ...bass, strings: [...bass.strings] }))
    expect(app.events.filter((event) => event.type === 'tuner.capo')).toEqual([
      { type: 'tuner.capo', action: 'enable', instrument: 'guitar' },
      { type: 'tuner.capo', action: 'disable', instrument: 'guitar' },
    ])
    const attempts = app.v2()
    const last = attempts[attempts.length - 1]
    expect(last).toMatchObject({ type: 'tuning.v2.start', instrument: 'bass' })
    expect(last).not.toHaveProperty('capo')
  })

  it('EC-capo-scope isolates checks, consent and stable outcomes without saving shifted notes', async () => {
    const app = mount()
    await app.listening()
    app.play(110)
    expect(app.result.current.checkedStrings).toContain(1)
    act(() => app.result.current.capo?.change(2))
    expect(app.result.current.checkedStrings).toEqual([])
    expect(app.result.current.tuning.strings[0]?.pitch.note).toBe('F#')
    expect(app.result.current.capo?.open.strings[0]?.pitch.note).toBe('E')
    app.play(92.4986)
    expect(app.v2().filter((e) => e.type === 'tuning.v2.stable')).toMatchObject([
      { instrument: 'guitar' },
      { capo: 'on' },
    ])
    expect(app.events.filter((e) => e.type === 'tuner.capo')).toEqual([
      { type: 'tuner.capo', action: 'enable', instrument: 'guitar' },
    ])
    act(() => app.result.current.capo?.change(3))
    act(() => app.result.current.capo?.change(0))
    expect(app.events.filter((e) => e.type === 'tuner.capo')).toHaveLength(3)
    setAnalyticsEnabled(false)
    act(() => app.result.current.capo?.change(2))
    expect(app.events.filter((e) => e.type === 'tuner.capo')).toHaveLength(3)
    act(() => app.result.current.selectTuning({ ...bass, strings: [...bass.strings] }))
    expect(app.result.current.capo?.fret).toBe(0)
  })

  it('EC-intonation-isolation excludes intonation readings from attempt, checkmarks and review', async () => {
    const mode = { current: false }
    const app = mount(mode)
    await app.listening()
    mode.current = true
    app.rerender()
    app.play(110)
    expect(app.result.current.checkedStrings).toEqual([])
    expect(app.result.current.analysis).toBeNull()
    mode.current = false
    app.rerender()
    app.stop()
    expect(app.v2().map((e) => e.type)).toEqual([
      'tuning.v2.start',
      'tuning.v2.end',
      'tuning.v2.start',
      'tuning.v2.end',
    ])
    expect(app.events.filter((e) => e.type === 'session.end')).toMatchObject([
      { inTune: false },
    ])
  })

  it('EC-attempt-switch keeps the guitar hit on guitar while reproducing the legacy bass attribution', async () => {
    const app = mount()
    await app.listening()
    app.play(110)
    act(() => app.result.current.selectTuning({ ...bass, strings: [...bass.strings] }))
    app.stop()
    expect(app.events.filter((e) => e.type === 'session.end')).toMatchObject([
      { instrument: 'bass', inTune: true },
    ])
    expect(readReviewState().successfulSessions).toBe(1)
    const ends = app.v2().filter((e) => e.type === 'tuning.v2.end')
    expect(ends).toMatchObject([
      {
        instrument: 'guitar',
        outcome: 'stable',
        reason: 'context',
        origin: 'auto',
        platform: 'ios',
        version: '1.2.3',
        mode: 'strings',
      },
      { instrument: 'bass', outcome: 'no-signal', reason: 'stop', origin: 'context' },
    ])
    expect(ends[0]?.attemptId).not.toBe(ends[1]?.attemptId)
    expect(JSON.stringify(app.v2())).not.toMatch(
      /private-id|secret|frequency|clarity|cents|pitchHit|strings":\[/,
    )
  })

  it('EC-attempt-restart separates silence, Stop, manual Start, interruption and error', async () => {
    const app = mount()
    await app.listening()
    app.frame(0)
    app.stop()
    app.start()
    await app.listening()
    app.play(115)
    app.stop()
    app.start()
    await app.listening()
    stream.mockRejectedValueOnce(new MicStreamError('unavailable'))
    act(() => stream.mock.lastCall?.[1]?.())
    await waitFor(() => expect(app.result.current.pitch.status).toBe('error'))
    const starts = app.v2().filter((e) => e.type === 'tuning.v2.start')
    expect(starts.map((e) => e.origin)).toEqual(['auto', 'user', 'user'])
    expect(new Set(starts.map((e) => e.attemptId)).size).toBe(3)
    expect(app.v2().filter((e) => e.type === 'tuning.v2.end')).toMatchObject([
      { outcome: 'no-signal', reason: 'stop', durationMs: 85 },
      { outcome: 'off-target', reason: 'stop' },
      { outcome: 'no-signal', reason: 'interruption' },
    ])
    expect(app.v2().pop()).toMatchObject({
      type: 'tuning.v2.error',
      origin: 'restart',
      failure: 'unavailable',
    })
  })

  it('EC-attempt-denied reports a failed start without a listening attempt or retries', async () => {
    stream.mockRejectedValueOnce(new MicStreamError('permission-denied'))
    const app = mount()
    await waitFor(() => expect(app.result.current.pitch.error).toBe('permission-denied'))
    app.rerender()
    expect(app.v2()).toMatchObject([
      { type: 'tuning.v2.error', failure: 'permission-denied' },
    ])
  })

  it('EC-attempt-background closes once, waits for resume, and never fabricates an end on unmount', async () => {
    const app = mount()
    await app.listening()
    app.play(110)
    const visibility = (value: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    visibility('hidden')
    window.dispatchEvent(new Event('pagehide'))
    app.play(110)
    visibility('visible')
    await waitFor(() =>
      expect(app.v2().pop()).toMatchObject({
        type: 'tuning.v2.start',
        origin: 'resume',
      }),
    )
    app.unmount()
    expect(app.v2().filter((e) => e.type === 'tuning.v2.end')).toMatchObject([
      { reason: 'background', durationMs: 595 },
    ])
    expect(app.v2().filter((e) => e.type === 'tuning.v2.stable')).toHaveLength(1)
  })

  it('EC-attempt-consent discards progress on opt-out, including a quick off/on', async () => {
    setAnalyticsEnabled(false)
    const app = mount()
    await app.listening()
    app.play(110)
    expect(app.v2()).toEqual([])
    setAnalyticsEnabled(true)
    app.play(110)
    const first = app.v2()[0]
    expect(first).toMatchObject({ type: 'tuning.v2.start', origin: 'consent' })
    setAnalyticsEnabled(false)
    setAnalyticsEnabled(true)
    app.frame(0)
    app.stop()
    expect(app.v2().filter((e) => e.type === 'tuning.v2.end')).toMatchObject([
      { outcome: 'no-signal' },
    ])
    expect(app.v2().pop()?.attemptId).not.toBe(first?.attemptId)
    app.start()
    await app.listening()
    setAnalyticsEnabled(false)
    const before = app.v2()
    app.play(110)
    app.stop()
    expect(app.v2()).toEqual(before)
    expect(readReviewState().successfulSessions).toBe(2)
  })

  it('EC-attempt-draft resets on edits within the same draft, manual mode and chromatic without reusing a frame', async () => {
    const app = mount()
    await app.listening()
    app.play(110)
    act(() => app.result.current.editString(0, { note: 'D', octave: 2 }))
    act(() => app.result.current.editString(0, { note: 'C', octave: 2 }))
    act(() => app.result.current.selectString(1))
    act(() => app.result.current.setScreen('chromatic'))
    app.play(110)
    app.stop()
    expect(
      app
        .v2()
        .filter((e) => e.type === 'tuning.v2.end')
        .map((e) => e.outcome),
    ).toEqual(['stable', 'no-signal', 'no-signal', 'no-signal', 'stable'])
    expect(app.v2().filter((e) => e.type === 'tuning.v2.stable')).toMatchObject([
      { mode: 'strings' },
      { mode: 'chromatic' },
    ])
  })
})

describe('observer boundaries', () => {
  beforeEach(() => {
    stream.mockReset().mockResolvedValue(fake)
    setAnalyticsEnabled(true)
  })

  it('EC-attempt-storage drops the attempt on a policy change in another tab and forgets everything on clear', async () => {
    acceptPrivacyNotice()
    const app = mount()
    await app.listening()
    app.play(110)
    const first = app.v2()
    const key = 'anystring.v2.privacyAccepted'
    const policy = localStorage.getItem(key)
    localStorage.setItem(key, '')
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: '' }))
    app.play(110)
    expect(app.v2()).toEqual(first)
    localStorage.setItem(key, policy ?? '')
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: policy }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }))
    app.frame(0)
    expect(app.v2().filter((e) => e.type === 'tuning.v2.start')).toHaveLength(2)
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    app.play(110)
    app.stop()
    expect(app.v2().filter((e) => e.type === 'tuning.v2.stable')).toHaveLength(1)
    expect(app.v2().filter((e) => e.type === 'tuning.v2.end')).toEqual([])
  })

  it('EC-attempt-uuid keeps tuning and counting reviews without randomUUID', async () => {
    acceptPrivacyNotice()
    vi.stubGlobal('crypto', {})
    const app = mount()
    await app.listening()
    app.play(110)
    app.stop()
    expect(app.v2()).toEqual([])
    expect(readReviewState().successfulSessions).toBe(1)
  })

  it('EC-attempt-resume ignores duplicate foreground events and splits only after a real interruption', async () => {
    installAppResumeHandlers()
    acceptPrivacyNotice()
    const app = mount()
    await app.listening()
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    app.play(110)
    act(() => stream.mock.lastCall?.[1]?.())
    await waitFor(() => expect(stream).toHaveBeenCalledTimes(2))
    await app.listening()
    app.frame(0)
    app.stop()
    expect(app.v2().filter((e) => e.type === 'tuning.v2.end')).toMatchObject([
      { reason: 'interruption', origin: 'auto', outcome: 'stable' },
      { reason: 'stop', origin: 'restart', outcome: 'no-signal' },
    ])
  })
})

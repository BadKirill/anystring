import { useLayoutEffect, useRef } from 'react'

import type { MicObservation, MicObserver } from '../audio/pitchState'
import type { AnalyticsPlatform, AnalyticsEvent } from '../core/analytics'
import {
  endAttempt,
  readAttempt,
  startAttempt,
  type Attempt,
  type AttemptContext,
  type Calibration,
  type AttemptIdentity,
  type AttemptOrigin,
  type EndReason,
} from '../core/analytics/attempt'
import { A4_FREQUENCY_HZ, pitchToMidi } from '../core/music'
import { tuningLockKey } from '../core/tunings'
import { isAnalyticsEnabled, onAnalyticsChange } from '../storage/telemetryStore'
import type { TunerState } from './appState'

interface Options {
  configured: boolean
  platform: AnalyticsPlatform
  version: string
  track: (event: AnalyticsEvent) => void
  now: () => number
}

interface Recorder {
  attempt: Attempt | null
  listening: boolean
  options: Options
  state: TunerState
}

function calibration(hz: number): Calibration {
  if (hz === A4_FREQUENCY_HZ) return 'standard'
  return hz < A4_FREQUENCY_HZ ? 'lower' : 'higher'
}

function reportCalibration({ state, options }: Recorder): void {
  if (
    !options.configured ||
    !isAnalyticsEnabled() ||
    document.visibilityState === 'hidden'
  )
    return
  options.track({
    type: 'tuner.calibration',
    calibration: calibration(state.concertPitchHz),
    platform: options.platform,
    version: options.version,
    instrument: state.tuning.instrument,
  })
}

function context({ state, options }: Recorder): AttemptContext {
  const { screen, manualStringIndex, tuning } = state
  const selection = manualStringIndex === null ? 'auto' : 'manual'
  return {
    platform: options.platform,
    version: options.version,
    instrument: tuning.instrument,
    ...(state.capo?.fret && screen === 'strings' ? { capo: 'on' as const } : {}),
    mode: screen,
    calibration: calibration(state.concertPitchHz),
    selection: screen === 'chromatic' ? 'nearest' : selection,
  }
}

function scope(recorder: Recorder): string {
  if (recorder.state.checkingIntonation) return 'intonation'
  const { tuning } = recorder.state
  const { mode, selection, instrument } = context(recorder)
  const key = tuningLockKey(
    tuning.id,
    tuning.strings.map((s) => pitchToMidi(s.pitch)),
  )
  return [mode, selection, instrument, key, recorder.state.concertPitchHz].join(':')
}

function identity(recorder: Recorder, origin: AttemptOrigin): AttemptIdentity | null {
  if (
    recorder.state.checkingIntonation ||
    !recorder.options.configured ||
    !isAnalyticsEnabled() ||
    document.visibilityState === 'hidden'
  )
    return null
  try {
    return { ...context(recorder), attemptId: crypto.randomUUID(), origin }
  } catch {
    return null
  }
}

function open(recorder: Recorder, origin: AttemptOrigin): void {
  const id = identity(recorder, origin)
  if (!id) return
  const result = startAttempt(id, recorder.options.now())
  recorder.attempt = result.attempt
  result.events.forEach(recorder.options.track)
}

function close(recorder: Recorder, reason: EndReason): void {
  const { attempt, options } = recorder
  recorder.attempt = null
  if (attempt && isAnalyticsEnabled())
    options.track(endAttempt(attempt, reason, options.now()))
}

function measure(
  recorder: Recorder,
  event: Extract<MicObservation, { kind: 'frame' }>,
): void {
  const { attempt, state, options } = recorder
  if (!attempt || document.visibilityState === 'hidden') return
  const result = readAttempt(attempt, event, state, options.now())
  recorder.attempt = result.attempt
  result.events.forEach(options.track)
}

function health(
  { track, platform, version }: Options,
  event: Extract<MicObservation, { kind: 'health' }>,
): void {
  if (!isAnalyticsEnabled() || document.visibilityState === 'hidden') return
  track({ type: 'audio.health', platform, version, ...event.report })
}

function micObserver(recorder: Recorder): MicObserver {
  return (event) => {
    if (event.kind === 'health') {
      health(recorder.options, event)
      return
    }
    if (event.kind === 'frame') {
      measure(recorder, event)
      return
    }
    if (event.kind === 'listening') {
      if (recorder.listening || document.visibilityState === 'hidden') return
      recorder.listening = true
      open(recorder, event.origin)
      return
    }
    recorder.listening = false
    if (event.kind === 'error') {
      close(recorder, 'mic-error')
      const id = identity(recorder, event.origin)
      if (id)
        recorder.options.track({ ...id, type: 'tuning.v2.error', failure: event.failure })
      return
    }
    close(recorder, event.kind)
  }
}

function subscribe(recorder: Recorder): () => void {
  const hidden = () => {
    recorder.listening = false
    close(recorder, 'background')
  }
  const visibility = () => {
    if (document.visibilityState === 'hidden') hidden()
  }
  const unsubscribe = onAnalyticsChange(() => {
    recorder.attempt = null
    if (recorder.listening) open(recorder, 'consent')
  })
  window.addEventListener('pagehide', hidden)
  document.addEventListener('visibilitychange', visibility)
  return () => {
    unsubscribe()
    window.removeEventListener('pagehide', hidden)
    document.removeEventListener('visibilitychange', visibility)
  }
}

export function useAttemptTelemetry(state: TunerState, options: Options): void {
  const { observer } = state.pitch
  const recorder = useRef<Recorder>({
    attempt: null,
    listening: false,
    state,
    options,
  }).current
  useLayoutEffect(() => {
    const previous = recorder.state
    const recalibrated = state.concertPitchHz !== previous.concertPitchHz
    const changed =
      recalibrated ||
      state.checkingIntonation !== previous.checkingIntonation ||
      state.tuning !== previous.tuning ||
      state.screen !== previous.screen ||
      state.manualStringIndex !== previous.manualStringIndex
    const before = changed ? scope(recorder) : null
    recorder.options = options
    recorder.state = state
    if (recalibrated) reportCalibration(recorder)
    if (recorder.listening && changed && before !== scope(recorder)) {
      close(recorder, 'context')
      open(recorder, 'context')
    }
  }, [recorder, options, state])
  useLayoutEffect(() => {
    if (!observer || !options.configured) return
    observer.current = micObserver(recorder)
    const unsubscribe = subscribe(recorder)
    return () => {
      observer.current = null
      unsubscribe()
    }
  }, [recorder, observer, options.configured])
}

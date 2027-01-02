import { useEffect, useMemo, useRef, useState } from 'react'

import {
  languageTag,
  observeTuner,
  tunerSnapshot,
  type AnalyticsEvent,
  type AnalyticsPlatform,
  type ObserveState,
} from '../core/analytics'
import { promptAfterSuccess } from '../core/review'
import { analyticsPlatform, isNativePlatform } from '../platform/runtime'
import { requestStoreReview } from '../platform/reviewPrompt'
import { postTelemetry } from '../platform/telemetryClient'
import {
  analyticsClientId,
  analyticsRevision,
  isAnalyticsEnabled,
  readReviewState,
  writeReviewState,
} from '../storage/telemetryStore'

import { createAnalyticsSink } from './analyticsSink'
import { useAttemptTelemetry } from './useAttemptTelemetry'
import type { TunerState } from './appState'

export interface UsageTelemetry {
  track: (event: AnalyticsEvent) => void
  webReviewVisible: boolean
  dismissWebReview: () => void
}

export interface UsageTelemetryOptions {
  track?: (event: AnalyticsEvent) => void
  now?: () => number
  version?: string
  platform?: AnalyticsPlatform
  isNative?: boolean
  requestReview?: () => Promise<void>
}

interface ReviewContext {
  now: number
  version: string
  platform: AnalyticsPlatform
  isNative: boolean
  requestReview: () => Promise<void>
  track: (event: AnalyticsEvent) => void
  showWeb: () => void
}

export function defaultTrack(
  appId = __TELEMETRY_APP_ID__,
): (event: AnalyticsEvent) => void {
  let send: ((event: AnalyticsEvent) => void) | undefined
  return (event) => {
    if (!send) {
      if (appId === '' || !isAnalyticsEnabled()) {
        return
      }
      const clientId = analyticsClientId(() => crypto.randomUUID())
      if (clientId === null) {
        return
      }
      try {
        send = createAnalyticsSink({
          appId,
          enabled: isAnalyticsEnabled,
          clientId: () => clientId,
          sessionId: crypto.randomUUID(),
          testMode: import.meta.env.DEV,
          post: (bodies) => {
            const revision = analyticsRevision()
            return postTelemetry(
              bodies,
              () => revision === analyticsRevision() && isAnalyticsEnabled(),
            )
          },
        }).track
      } catch {
        // Older WebViews may lack randomUUID even when an install ID already exists.
        return
      }
    }
    send(event)
  }
}

function applyReviewPrompt(inTune: boolean, context: ReviewContext): void {
  if (!inTune) {
    return
  }
  const result = promptAfterSuccess(
    readReviewState(),
    context.now,
    context.version,
    context.isNative ? 'native' : 'web',
  )
  writeReviewState(result.state)
  if (result.prompt === 'none') {
    return
  }
  context.track({ type: 'review.request', platform: context.platform })
  if (result.prompt === 'web') {
    context.showWeb()
    return
  }
  void context.requestReview()
}

function emitUsage(
  state: TunerState,
  previous: ObserveState,
  track: (event: AnalyticsEvent) => void,
  context: ReviewContext,
): ObserveState {
  const result = observeTuner(
    previous,
    tunerSnapshot({
      screen: state.screen,
      tuning: state.tuning,
      listening: state.pitch.status === 'listening',
      failure: state.pitch.status === 'error' ? state.pitch.error : null,
      inTune:
        state.analysis?.kind !== 'unison' &&
        (state.analysis?.direction === 'in-tune' || state.pitchHit),
    }),
    context.now,
  )
  result.events.forEach(track)
  applyReviewPrompt(result.ended?.inTune === true, context)
  return { snapshot: result.snapshot, session: result.session }
}

function useCapoTelemetry(state: TunerState, track: (event: AnalyticsEvent) => void) {
  const fret = state.capo?.fret ?? 0
  const { instrument } = state.tuning
  const previous = useRef({ fret, instrument })
  useEffect(() => {
    const before = previous.current
    previous.current = { fret, instrument }
    if (before.fret === fret || !isAnalyticsEnabled()) return
    const action = fret === 0 ? 'disable' : before.fret === 0 ? 'enable' : 'move'
    track({
      type: 'tuner.capo',
      action,
      instrument: fret === 0 ? before.instrument : instrument,
    })
  }, [fret, instrument, track])
}

function useAppOpen(
  track: UsageTelemetry['track'],
  platform: AnalyticsPlatform,
  version: string,
) {
  const opened = useRef(false)
  useEffect(() => {
    if (!opened.current) {
      opened.current = true
      track({
        type: 'app.open',
        platform,
        version,
        language: languageTag(navigator.language),
      })
    }
  }, [track, platform, version])
}

export function useUsageTelemetry(
  state: TunerState,
  options: UsageTelemetryOptions = {},
): UsageTelemetry {
  const track = useMemo(() => options.track ?? defaultTrack(), [options.track])
  useCapoTelemetry(state, track)
  const previous = useRef<ObserveState>({ snapshot: null, session: null })
  const [webReviewVisible, setWebReviewVisible] = useState(false)
  const now = options.now ?? Date.now
  const version = options.version ?? __APP_VERSION__
  const platform = options.platform ?? analyticsPlatform()
  useAttemptTelemetry(state, {
    platform,
    version,
    track,
    now: options.now ?? (() => performance.now()),
    configured: options.track !== undefined || __TELEMETRY_APP_ID__ !== '',
  })
  const native = options.isNative ?? isNativePlatform()
  const requestReview = options.requestReview ?? requestStoreReview

  useAppOpen(track, platform, version)
  useEffect(() => {
    previous.current = emitUsage(state, previous.current, track, {
      now: now(),
      version,
      platform,
      isNative: native,
      requestReview,
      track,
      showWeb: () => {
        setWebReviewVisible(true)
      },
    })
  }, [state, track, now, version, platform, native, requestReview])

  return {
    track,
    webReviewVisible,
    dismissWebReview: () => {
      setWebReviewVisible(false)
    },
  }
}

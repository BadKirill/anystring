import { atStandardPitch, pitchToMidi } from '../music'
import { analyze, analyzeChromatic, analyzeString } from '../tunings/analyzer'

import type { Instrument, Tuning } from '../tunings/types'
import type { AnalyticsPlatform, MicFailure, ScreenName } from './events'

export type AttemptOrigin = 'auto' | 'user' | 'restart' | 'resume' | 'context' | 'consent'
export type EndReason = 'stop' | 'mic-error' | 'context' | 'background' | 'interruption'
export type Outcome =
  | 'no-signal'
  | 'no-pitch'
  | 'off-target'
  | 'ambiguous'
  | 'transient'
  | 'stable'
  | 'complete'

export type Calibration = 'lower' | 'standard' | 'higher'

export interface AttemptContext {
  capo?: 'on'
  platform: AnalyticsPlatform
  version: string
  instrument: Instrument
  mode: ScreenName
  calibration: Calibration
  selection: 'auto' | 'manual' | 'nearest'
}

export interface AttemptIdentity extends AttemptContext {
  attemptId: string
  origin: AttemptOrigin
}

interface Milestones {
  signalMs?: number
  pitchMs?: number
  stableMs?: number
}

export type AttemptEvent = AttemptIdentity &
  (
    | { type: 'tuning.v2.start' }
    | { type: 'tuning.v2.error'; failure: MicFailure }
    | ({
        type:
          | 'tuning.v2.signal'
          | 'tuning.v2.pitch'
          | 'tuning.v2.stable'
          | 'tuning.v2.complete'
      } & Milestones)
    | ({
        type: 'tuning.v2.end'
        reason: EndReason
        outcome: Outcome
        durationMs: number
        activeMs?: number
      } & Milestones)
  )

// Only the local observer sees tuning data and the current accepted measurement.
export interface AttemptFrame {
  signal: boolean
  frequency: number | null
}

export interface AttemptTarget {
  concertPitchHz?: number
  tuning: Tuning
  manualStringIndex: number | null
}

export interface Attempt {
  identity: AttemptIdentity
  startedAt: number
  times: Milestones
  outcome: Outcome
  hold: { target: number; count: number; at: number } | null
  checked: readonly number[]
}

export interface AttemptStep {
  attempt: Attempt
  events: AttemptEvent[]
}

const HOLD_WINDOWS = 3
// Normal hops are ~85–93 ms. A stalled stream must not bridge two plucks.
const MAX_HOP_MS = 250

export function startAttempt(identity: AttemptIdentity, now: number): AttemptStep {
  return {
    attempt: {
      identity,
      startedAt: now,
      times: {},
      outcome: 'no-signal',
      hold: null,
      checked: [],
    },
    events: [{ ...identity, type: 'tuning.v2.start' }],
  }
}

function elapsed(attempt: Attempt, now: number): number {
  return Math.max(0, Math.round(now - attempt.startedAt))
}

export function endAttempt(
  attempt: Attempt,
  reason: EndReason,
  now: number,
): AttemptEvent {
  const durationMs = elapsed(attempt, now)
  const { signalMs } = attempt.times
  return {
    ...attempt.identity,
    type: 'tuning.v2.end',
    ...attempt.times,
    reason,
    outcome: attempt.outcome,
    durationMs,
    ...(signalMs === undefined ? {} : { activeMs: durationMs - signalMs }),
  }
}

type Match = number | 'ambiguous' | 'off-target'

function matchTarget(mode: ScreenName, frequency: number, target: AttemptTarget): Match {
  if (mode === 'chromatic') {
    const raw = analyzeChromatic(frequency)
    return raw.direction === 'in-tune' ? pitchToMidi(raw.pitch) : 'off-target'
  }
  const { tuning, manualStringIndex } = target
  const raw =
    manualStringIndex === null
      ? analyze(frequency, tuning)
      : analyzeString(frequency, tuning, manualStringIndex)
  if (raw?.direction !== 'in-tune') return 'off-target'
  return raw.stringIndex ?? 'ambiguous'
}

function registerHit(step: AttemptStep, index: number, total: number, now: number): void {
  const { attempt, events } = step
  if (attempt.checked.includes(index)) return
  if (attempt.times.stableMs === undefined) {
    attempt.times.stableMs = elapsed(attempt, now)
    attempt.outcome = 'stable'
    events.push({ ...attempt.identity, type: 'tuning.v2.stable', ...attempt.times })
  }
  if (attempt.identity.mode === 'chromatic') return
  attempt.checked = [...attempt.checked, index]
  if (attempt.checked.length === total) {
    attempt.outcome = 'complete'
    events.push({ ...attempt.identity, type: 'tuning.v2.complete', ...attempt.times })
  }
}

function advanceHold(step: AttemptStep, match: Match, total: number, now: number): void {
  const { attempt } = step
  if (typeof match !== 'number') {
    attempt.hold = null
    if (match === 'ambiguous' && attempt.outcome === 'off-target')
      attempt.outcome = 'ambiguous'
    return
  }
  if (attempt.times.stableMs === undefined) attempt.outcome = 'transient'
  const last = attempt.hold
  const continuing = last?.target === match && now - last.at <= MAX_HOP_MS
  const count = continuing ? last.count + 1 : 1
  attempt.hold = { target: match, count, at: now }
  if (count === HOLD_WINDOWS) registerHit(step, match, total, now)
}

export function readAttempt(
  previous: Attempt,
  frame: AttemptFrame,
  target: AttemptTarget,
  now: number,
): AttemptStep {
  const attempt = { ...previous, times: { ...previous.times } }
  const events: AttemptEvent[] = []
  const step = { attempt, events }
  const { identity, times } = attempt
  if (frame.signal && times.signalMs === undefined) {
    times.signalMs = elapsed(attempt, now)
    attempt.outcome = 'no-pitch'
    events.push({ ...identity, type: 'tuning.v2.signal', ...times })
  }
  if (!frame.signal || frame.frequency === null) {
    attempt.hold = null
    return step
  }
  if (times.pitchMs === undefined) {
    times.pitchMs = elapsed(attempt, now)
    attempt.outcome = 'off-target'
    events.push({ ...identity, type: 'tuning.v2.pitch', ...times })
  }
  const match = matchTarget(
    identity.mode,
    atStandardPitch(frame.frequency, target.concertPitchHz),
    target,
  )
  advanceHold(step, match, target.tuning.strings.length, now)
  return step
}

import { IN_TUNE_CENTS, type TuneDirection } from '../tunings/analyzer'

export interface PitchStabilizerState {
  consecutiveInTune: number
  consecutiveDrift: number
  latched: boolean
  lastSignalMs: number
  attackEndsMs: number
  hadSignal: boolean
  signalMissing: boolean
}

export function initialPitchStabilizerState(): PitchStabilizerState {
  return {
    consecutiveInTune: 0,
    consecutiveDrift: 0,
    latched: false,
    lastSignalMs: 0,
    attackEndsMs: 0,
    hadSignal: false,
    signalMissing: false,
  }
}

export interface StabilizePitchInput {
  cents: number
  direction: TuneDirection
  clarity: number
  nowMs: number
  hasSignal: boolean
}

export interface StabilizePitchOutput {
  cents: number
  direction: TuneDirection
  state: PitchStabilizerState
}

const LOCK_READINGS = 2
const ATTACK_MS = 200
const UNLOCK_CENTS = 14
const DRIFT_READINGS = 3
const DECAY_HOLD_MS = 450
// Stay at the in-tune edge so a still-sharp attack is not damped into the green band.
const SHARP_ATTACK_THRESHOLD = IN_TUNE_CENTS
const SHARP_DAMPING = 0.35
const MIN_CLARITY = 0.5

function directionFor(cents: number): TuneDirection {
  if (Math.abs(cents) <= IN_TUNE_CENTS) {
    return 'in-tune'
  }
  return cents < 0 ? 'tighten' : 'loosen'
}

function dampAttackSharpness(cents: number, nowMs: number, attackEndsMs: number): number {
  if (nowMs >= attackEndsMs || cents <= SHARP_ATTACK_THRESHOLD) {
    return cents
  }
  const excess = cents - SHARP_ATTACK_THRESHOLD
  return SHARP_ATTACK_THRESHOLD + excess * SHARP_DAMPING
}

function withSignal(state: PitchStabilizerState, nowMs: number): PitchStabilizerState {
  const next = { ...state, lastSignalMs: nowMs, signalMissing: false }
  if (state.hadSignal) {
    return next
  }
  return { ...next, attackEndsMs: nowMs + ATTACK_MS, hadSignal: true }
}

function latchedReading(state: PitchStabilizerState): StabilizePitchOutput {
  return { cents: 0, direction: 'in-tune', state }
}

function applyInTuneProgress(
  state: PitchStabilizerState,
  displayCents: number,
): StabilizePitchOutput {
  const next = {
    ...state,
    consecutiveDrift: 0,
    consecutiveInTune: state.consecutiveInTune + 1,
  }
  if (next.consecutiveInTune >= LOCK_READINGS) {
    return latchedReading({ ...next, latched: true })
  }
  return {
    cents: displayCents,
    direction: directionFor(displayCents),
    state: next,
  }
}

function applyOutOfTuneReading(
  state: PitchStabilizerState,
  displayCents: number,
  rawCents: number,
): StabilizePitchOutput {
  const consecutiveDrift = state.consecutiveDrift + 1
  const latched =
    state.latched &&
    Math.abs(rawCents) <= UNLOCK_CENTS &&
    consecutiveDrift < DRIFT_READINGS
  const next = { ...state, consecutiveInTune: 0, consecutiveDrift, latched }
  if (next.latched) {
    return latchedReading(next)
  }
  return {
    cents: displayCents,
    direction: directionFor(displayCents),
    state: next,
  }
}

function clearExpiredDropout(
  state: PitchStabilizerState,
  nowMs: number,
): PitchStabilizerState {
  return state.signalMissing && nowMs - state.lastSignalMs >= DECAY_HOLD_MS
    ? initialPitchStabilizerState()
    : state
}

export function stabilizePitchDisplay(
  state: PitchStabilizerState,
  input: StabilizePitchInput,
): StabilizePitchOutput {
  const { cents: rawCents, direction: rawDirection, clarity, nowMs, hasSignal } = input

  if (!hasSignal || clarity < MIN_CLARITY) {
    if (state.latched && nowMs - state.lastSignalMs < DECAY_HOLD_MS) {
      return latchedReading({ ...state, signalMissing: true })
    }
    return {
      cents: rawCents,
      direction: rawDirection,
      state: initialPitchStabilizerState(),
    }
  }

  const previous = clearExpiredDropout(state, nowMs)
  const next = withSignal(previous, nowMs)
  const displayCents = dampAttackSharpness(rawCents, nowMs, next.attackEndsMs)

  if (Math.abs(displayCents) <= IN_TUNE_CENTS) {
    return applyInTuneProgress(next, displayCents)
  }

  return applyOutOfTuneReading(next, displayCents, rawCents)
}

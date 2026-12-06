import { IN_TUNE_CENTS } from '../tunings/analyzer'

/** Sharpest start that still counts as "just above" the target note. */
export const PASS_SHARP_CENTS = 20

export interface TargetPassState {
  tuningKey: string
  stringIndex: number | null
  previousCents: number | null
}

export interface TargetPassInput {
  tuningKey: string
  stringIndex: number | null
  cents: number | null
}

export interface TargetPassStep {
  state: TargetPassState
  passed: boolean
}

export function initialTargetPass(): TargetPassState {
  return { tuningKey: '', stringIndex: null, previousCents: null }
}

function fellThrough(previous: number, cents: number): boolean {
  const startedNear = previous >= -IN_TUNE_CENTS && previous <= PASS_SHARP_CENTS
  const nowFlat = cents < -IN_TUNE_CENTS
  return startedNear && nowFlat && cents < previous
}

function remember(input: TargetPassInput): TargetPassState {
  return {
    tuningKey: input.tuningKey,
    stringIndex: input.stringIndex,
    previousCents: input.cents,
  }
}

export function stepTargetPass(
  state: TargetPassState,
  input: TargetPassInput,
): TargetPassStep {
  const { tuningKey, stringIndex, cents } = input
  if (stringIndex === null || cents === null) {
    return { state: initialTargetPass(), passed: false }
  }
  const previous =
    state.tuningKey === tuningKey && state.stringIndex === stringIndex
      ? state.previousCents
      : null
  const passed = previous !== null && fellThrough(previous, cents)
  return { state: remember(input), passed }
}

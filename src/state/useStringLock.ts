import { useEffect, useRef } from 'react'

import {
  initialStringLock,
  stepStringLock,
  type StringLockInput,
  type StringLockStep,
} from '../core/tunings'
import { pulseHaptic } from '../platform/hapticPulse'
import { preferenceSnapshot } from '../storage/preferencesStore'

interface LockFrame {
  input: StringLockInput
  step: StringLockStep
}

function sameInput(a: StringLockInput, b: StringLockInput): boolean {
  return (
    a.tuningKey === b.tuningKey &&
    a.screen === b.screen &&
    a.stringIndex === b.stringIndex &&
    a.inTune === b.inTune
  )
}

function nextFrame(previous: LockFrame | null, input: StringLockInput): LockFrame {
  // Replaying the reading that cleared a new tuning would immediately re-lock it.
  if (previous && sameInput(previous.input, input)) return previous
  const state = previous?.step.state ?? initialStringLock(input.tuningKey)
  return { input, step: stepStringLock(state, input) }
}

export function useStringLock(input: StringLockInput): readonly number[] {
  const committed = useRef<LockFrame | null>(null)
  const frame = nextFrame(committed.current, input)

  // Paint the check with the reading. Only a committed edge may trigger haptics,
  // even if StrictMode replays the effect.
  useEffect(() => {
    if (committed.current === frame) return
    committed.current = frame
    if (frame.step.pulse && preferenceSnapshot().hapticOnTune) {
      pulseHaptic()
    }
  }, [frame])

  return frame.step.state.checked
}

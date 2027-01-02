import { useLayoutEffect, useRef } from 'react'

import {
  initialTargetPass,
  stepTargetPass,
  type TargetPassInput,
  type TargetPassStep,
} from '../core/signal/targetPass'

interface Frame {
  input: TargetPassInput
  readingId?: number
  step: TargetPassStep
}

function sameFrame(previous: Frame, input: TargetPassInput, readingId?: number): boolean {
  return (
    previous.readingId === readingId &&
    previous.input.tuningKey === input.tuningKey &&
    previous.input.stringIndex === input.stringIndex &&
    previous.input.cents === input.cents
  )
}

// The lock consumes this render's pass. Waiting for an effect would give
// the next string a stale true value for one render and a permanent check.
export function useTargetPass(input: TargetPassInput, readingId?: number): boolean {
  const committed = useRef<Frame | null>(null)
  const previous = committed.current
  const step =
    previous && sameFrame(previous, input, readingId)
      ? previous.step
      : stepTargetPass(previous?.step.state ?? initialTargetPass(), input)
  useLayoutEffect(() => {
    committed.current = { input, readingId, step }
  })
  return step.passed
}

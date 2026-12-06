import { useEffect, useRef, useState } from 'react'

import {
  initialTargetPass,
  stepTargetPass,
  type TargetPassInput,
  type TargetPassState,
} from '../core/signal/targetPass'

function stepMark(input: TargetPassInput): string {
  return `${input.tuningKey}\u0000${String(input.stringIndex)}\u0000${String(input.cents)}`
}

export function useTargetPass(input: TargetPassInput): boolean {
  const stateRef = useRef<TargetPassState>(initialTargetPass())
  const seenRef = useRef<string | null>(null)
  const [passed, setPassed] = useState(false)
  const { tuningKey, stringIndex, cents } = input

  useEffect(() => {
    const next = { tuningKey, stringIndex, cents }
    const mark = stepMark(next)
    // StrictMode replays this effect. The same reading must not step twice.
    if (seenRef.current === mark) {
      return
    }
    seenRef.current = mark
    const step = stepTargetPass(stateRef.current, next)
    stateRef.current = step.state
    setPassed(step.passed)
  }, [tuningKey, stringIndex, cents])

  return passed
}

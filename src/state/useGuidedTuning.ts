import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import type { PitchState } from '../audio/pitchState'
import { startGuide, stepGuide, type GuidedStep } from '../core/tunings/guided'
import type { Tuning } from '../core/tunings'

interface Run {
  tuning: Tuning
  initial: GuidedStep
}

export function useGuidedTuning(tuning: Tuning, pitch: PitchState, strings: boolean) {
  const [run, setRun] = useState<Run | null>(null)
  const committed = useRef<{ run: Run; step: GuidedStep } | null>(null)
  const enabled = strings && pitch.status === 'listening' && tuning.strings.length > 0
  const cancel = useCallback(() => {
    setRun(null)
  }, [])
  const start = () => {
    if (enabled) setRun({ tuning, initial: startGuide(pitch.readingId) })
  }

  const previous = committed.current
  const prior = previous?.run === run ? previous.step : run?.initial
  const current =
    enabled && run?.tuning === tuning && prior ? stepGuide(prior, tuning, pitch) : null
  // As with target-pass detection, a discarded React render cannot confirm a note.
  useLayoutEffect(() => {
    committed.current = run && current ? { run, step: current } : null
    if (run && !current) cancel()
  }, [run, current, cancel])

  useEffect(() => {
    if (!run) return
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cancel()
    }
    window.addEventListener('pagehide', cancel)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', cancel)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [run, cancel])

  return { current, start, cancel }
}

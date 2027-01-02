import { useCallback, useRef, useState, type RefObject } from 'react'

import type { MicObserver, PitchState } from './pitchState'
import { useMicControls } from './useMicControls'

export type { PitchState, PitchStatus } from './pitchState'

export function usePitch(): PitchState & {
  start: () => void
  stop: () => void
  observer?: RefObject<MicObserver | null>
} {
  const observer = useRef<MicObserver | null>(null)
  const notify = useCallback<MicObserver>((event) => observer.current?.(event), [])
  const [state, setState] = useState<PitchState>({
    status: 'idle',
    error: null,
    frequency: null,
    clarity: null,
  })
  const controls = useMicControls(setState, state.status, notify)
  return { ...state, ...controls, observer }
}

import type { AudioHealth } from '../core/analytics'
import type { InputAdvice } from './inputAdvice'
import type { MicError } from './micStream'

export type PitchStatus = 'idle' | 'starting' | 'listening' | 'error'

export interface PitchState {
  status: PitchStatus
  error: MicError | null
  frequency: number | null
  clarity: number | null
  readingId?: number
  issue?: 'busy' | 'stalled' | 'clipping'
  advice?: InputAdvice
}

// Help text can change between two blanks without creating a pitch event.
export function clearPublishedPitch(state: PitchState, advice?: InputAdvice): PitchState {
  if (state.frequency === null && state.clarity === null) {
    return state.advice === advice ? state : { ...state, advice }
  }
  return {
    ...state,
    frequency: null,
    clarity: null,
    advice,
    readingId: (state.readingId ?? 0) + 1,
  }
}

export type CaptureOrigin = 'auto' | 'user' | 'restart'
export type MicObservation =
  | { kind: 'health'; report: AudioHealth }
  | { kind: 'listening'; origin: CaptureOrigin | 'resume' }
  | { kind: 'error'; origin: CaptureOrigin; failure: MicError }
  | { kind: 'stop' | 'interruption' }
  | { kind: 'frame'; signal: boolean; frequency: number | null }

export type MicObserver = (event: MicObservation) => void

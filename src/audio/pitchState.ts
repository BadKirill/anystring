import type { MicError } from './micStream'

export type PitchStatus = 'idle' | 'starting' | 'listening' | 'error'

export interface PitchState {
  status: PitchStatus
  error: MicError | null
  frequency: number | null
  clarity: number | null
  readingId?: number
}

export type CaptureOrigin = 'auto' | 'user' | 'restart'
export type MicObservation =
  | { kind: 'listening'; origin: CaptureOrigin | 'resume' }
  | { kind: 'error'; origin: CaptureOrigin; failure: MicError }
  | { kind: 'stop' | 'interruption' }
  | { kind: 'frame'; signal: boolean; frequency: number | null }

export type MicObserver = (event: MicObservation) => void

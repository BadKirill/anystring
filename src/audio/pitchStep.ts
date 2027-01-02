import { createMicWindowHandler } from './micWindowHandler'
import type { MicObservation, PitchState } from './pitchState'

export interface PitchWindow {
  samples: Float32Array
  rate: number
  concertPitchHz?: number
}

// A held jump has no publication. A blank clears the visible reading.
export type Publication = Pick<PitchState, 'frequency' | 'clarity' | 'advice'> | null

export interface PitchResult {
  publication: Publication
  observation: MicObservation
}

export function createPitchStep() {
  let state: PitchState = {
    status: 'listening',
    frequency: null,
    clarity: null,
    error: null,
  }
  let result: Publication = null
  let observation: MicObservation = { kind: 'frame', signal: false, frequency: null }
  const read = createMicWindowHandler(
    () => true,
    [],
    (update) => {
      state = typeof update === 'function' ? update(state) : update
      result = {
        frequency: state.frequency,
        clarity: state.clarity,
        advice: state.advice,
      }
    },
    (frame) => {
      observation = frame
    },
  )
  return (input: PitchWindow): PitchResult => {
    result = null
    read(input.samples, input.rate, input.concertPitchHz)
    return { publication: result, observation }
  }
}

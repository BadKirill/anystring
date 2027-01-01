import { createMicWindowHandler } from './micWindowHandler'
import type { PitchState } from './pitchState'

export interface PitchWindow {
  samples: Float32Array
  rate: number
}

// A held jump has no publication. A blank clears the visible reading.
export type PitchResult = Pick<PitchState, 'frequency' | 'clarity' | 'advice'> | null

export function createPitchStep() {
  let state: PitchState = {
    status: 'listening',
    frequency: null,
    clarity: null,
    error: null,
  }
  let result: PitchResult = null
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
  )
  return (input: PitchWindow): PitchResult => {
    result = null
    read(input.samples, input.rate)
    return result
  }
}

import { similarity } from './pitchCorrelation'
import { MIN_RMS } from './pitchDetector'

export type InputAdvice = 'quiet' | 'noise' | 'unclear'

// A troubleshooting suggestion, never a claim about the number of sources.
// Ignore very faint room tone and require structure for a quiet-note prompt.
function classify(samples: Float32Array, rms: number): InputAdvice | undefined {
  if (rms < MIN_RMS / 10) return undefined
  const correlated = similarity(samples, 1) >= 0.8
  if (rms < MIN_RMS) return correlated ? 'quiet' : undefined
  return correlated ? 'unclear' : 'noise'
}

export function createInputAdvice() {
  let previous: InputAdvice | undefined
  let pending: InputAdvice | undefined
  let count = 0
  const rejected = (samples: Float32Array, rms: number) => {
    pending = classify(samples, rms)
  }
  // Consume exactly once per window. A candidate that is still waiting for
  // confirmation breaks the streak just like silence or a confirmed note.
  const finish = () => {
    count = pending && previous === pending ? count + 1 : 1
    previous = pending
    pending = undefined
    return count >= 6 ? previous : undefined
  }
  return { rejected, finish }
}

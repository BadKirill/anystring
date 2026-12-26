import { useLayoutEffect, useRef } from 'react'

import {
  initialPitchStabilizerState,
  stabilizePitchDisplay,
  type PitchStabilizerState,
} from '../core/signal/pitchStabilizer'
import type { TuneDirection } from '../core/tunings'

export interface CentsDirection {
  cents: number
  direction: TuneDirection
  stringIndex?: number | null
}

function stabilizeAnalysis<T extends CentsDirection>(
  stabilizer: PitchStabilizerState,
  raw: T | null,
  clarity: number | null,
  hasSignal: boolean,
): { analysis: T | null; stabilizer: PitchStabilizerState } {
  const nowMs = performance.now()
  if (!raw) {
    const result = stabilizePitchDisplay(stabilizer, {
      cents: 0,
      direction: 'in-tune',
      clarity: clarity ?? 0,
      nowMs,
      hasSignal: false,
    })
    return { analysis: null, stabilizer: result.state }
  }

  const result = stabilizePitchDisplay(stabilizer, {
    cents: raw.cents,
    direction: raw.direction,
    clarity: clarity ?? 0,
    nowMs,
    hasSignal,
  })

  return {
    analysis: {
      ...raw,
      cents: result.cents,
      direction: result.direction,
    },
    stabilizer: result.state,
  }
}

interface CommittedReading<T> {
  scope: string
  index: number | undefined
  frame: number | T | null
  hasRaw: boolean
  analysis: T | null
  stabilizer: PitchStabilizerState
}

interface ReadingInput<T> {
  analysis: T | null
  clarity: number | null
  frequency: number | null
  scope: string
  readingId?: number
}

function resolveStringIndex<T extends CentsDirection>(
  analysis: T | null,
  previous: CommittedReading<T> | null,
  scope: string,
): number | undefined {
  return analysis?.stringIndex ?? (previous?.scope === scope ? previous.index : undefined)
}

function nextReading<T extends CentsDirection>(
  previous: CommittedReading<T> | null,
  { analysis, clarity, frequency, scope, readingId }: ReadingInput<T>,
): CommittedReading<T> {
  const sameScope = previous?.scope === scope
  const index = resolveStringIndex(analysis, previous, scope)
  const frame = readingId ?? analysis
  const hasRaw = analysis !== null
  const sameTarget = sameScope && previous.index === index
  if (sameTarget && previous.frame === frame && previous.hasRaw === hasRaw)
    return previous
  return {
    scope,
    index,
    frame,
    hasRaw,
    ...stabilizeAnalysis(
      sameTarget ? previous.stabilizer : initialPitchStabilizerState(),
      analysis,
      clarity,
      frequency !== null,
    ),
  }
}

export function useStableAnalysis<T extends CentsDirection>(
  rawAnalysis: T | null,
  clarity: number | null,
  frequency: number | null,
  scope: string,
  mode: 'stabilize' | 'passthrough' = 'stabilize',
  readingId?: number,
): T | null {
  const committed = useRef<CommittedReading<T> | null>(null)
  const next =
    mode === 'passthrough'
      ? null
      : nextReading(committed.current, {
          analysis: rawAnalysis,
          clarity,
          frequency,
          scope,
          readingId,
        })
  useLayoutEffect(() => {
    committed.current = next
  })
  return next?.analysis ?? (mode === 'passthrough' ? rawAnalysis : null)
}

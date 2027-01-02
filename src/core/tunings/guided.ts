import { pitchesEqual } from '../music'
import { analyzeString, type StringAnalysis } from './analyzer'
import type { Tuning } from './types'

// This pass is local to one uninterrupted run on one fixed tuning.
export interface GuidedStep {
  phase: 'tune' | 'verify' | 'complete'
  index: number
  checked: readonly number[]
  lastId: number
  cue: 'play' | 'change' | 'mute' | 'hold' | 'retune'
  reading: StringAnalysis | null
}

export interface GuidedInput {
  readingId?: number
  frequency: number | null
}

export function startGuide(lastId = 0): GuidedStep {
  return { phase: 'tune', index: 0, checked: [], lastId, cue: 'play', reading: null }
}

function advance(step: GuidedStep, tuning: Tuning, lastId: number): GuidedStep {
  const checked = [...step.checked, step.index]
  const end = checked.length === tuning.strings.length
  if (end && step.phase === 'verify') {
    return { ...step, lastId, checked, phase: 'complete', reading: null }
  }
  const index = end ? 0 : step.index + 1
  const before = tuning.strings[step.index]
  const after = tuning.strings[index]
  const unison = before && after && pitchesEqual(before.pitch, after.pitch)
  return {
    phase: end ? 'verify' : step.phase,
    index,
    checked: end ? [] : checked,
    lastId,
    cue: unison ? 'mute' : 'change',
    reading: null,
  }
}

// Do not tell the player to tighten the previous note while it still rings.
function ringing(step: GuidedStep, tuning: Tuning, frequency: number): boolean {
  if (step.cue === 'mute') return true
  if (step.cue !== 'change') return false
  const previous = (step.index || tuning.strings.length) - 1
  const tail = analyzeString(frequency, tuning, previous)
  return tail !== null && Math.abs(tail.cents) < 50
}

function isFresh(step: GuidedStep, readingId: number | undefined): readingId is number {
  return step.phase !== 'complete' && readingId !== undefined && readingId > step.lastId
}

export function stepGuide(
  step: GuidedStep,
  tuning: Tuning,
  input: GuidedInput,
): GuidedStep {
  const { readingId, frequency } = input
  if (!isFresh(step, readingId)) {
    return step
  }
  if (frequency === null) {
    return { ...step, lastId: readingId, cue: 'play', reading: null }
  }
  if (ringing(step, tuning, frequency)) return { ...step, lastId: readingId }
  const reading = analyzeString(frequency, tuning, step.index)
  if (!reading) return step
  const inTune = reading.direction === 'in-tune'
  if (inTune && step.cue === 'hold' && readingId === step.lastId + 1) {
    return advance(step, tuning, readingId)
  }
  const miss = step.phase === 'verify' ? 'retune' : 'play'
  return { ...step, lastId: readingId, reading, cue: inTune ? 'hold' : miss }
}

import { useMemo, useCallback, useState } from 'react'

import { usePitch } from '../audio/usePitch'
import { pitchesEqual, pitchToMidi, type Pitch } from '../core/music'
import type { TargetPassInput } from '../core/signal/targetPass'
import {
  analyze,
  analyzeChromatic,
  analyzeString,
  tuningLockKey,
  type ChromaticAnalysis,
  type StringAnalysis,
  type UnisonAnalysis,
  type StringLockInput,
  type Tuning,
} from '../core/tunings'
import { capoLimit, withCapo, type Capo } from '../core/tunings/capo'
import { DRAFT_TUNING_ID } from '../core/tunings/custom'
import { readActiveTuning, writeActiveTuning } from '../storage/customTuningsStore'

import { defaultTuning } from './tuningDefaults'
import { useSavedTunings } from './useSavedTunings'
import { useStableAnalysis } from './useStableAnalysis'
import { useStringLock } from './useStringLock'
import { useTargetPass } from './useTargetPass'

export { DRAFT_TUNING_ID }

export type TunerScreen = 'strings' | 'chromatic'

export type DisplayAnalysis =
  | ({ kind: 'string' } & StringAnalysis)
  | ({ kind: 'unison' } & UnisonAnalysis)
  | ({ kind: 'chromatic' } & ChromaticAnalysis)

function withEditedString(prev: Tuning, index: number, notePitch: Pitch): Tuning {
  const current = prev.strings[index]?.pitch
  if (current && pitchesEqual(current, notePitch)) {
    return prev
  }
  return {
    ...prev,
    id: DRAFT_TUNING_ID,
    name: prev.id === DRAFT_TUNING_ID ? prev.name : 'Custom',
    strings: prev.strings.map((s, i) => (i === index ? { pitch: notePitch } : s)),
  }
}

export interface TunerState {
  screen: TunerScreen
  setScreen: (screen: TunerScreen) => void
  tuning: Tuning
  capo?: Capo
  pickerTunings: Tuning[]
  tuningsRevision: number
  manualStringIndex: number | null
  analysis: DisplayAnalysis | null
  /** True for the reading that fell through the target on its way flat. */
  pitchHit: boolean
  checkedStrings: readonly number[]
  pitch: ReturnType<typeof usePitch>
  selectTuning: (tuning: Tuning) => void
  selectString: (index: number | null) => void
  editString: (index: number, pitch: Pitch) => void
  saveDraft: (name: string) => void
  deleteCustom: (id: string) => void
  renameCustom: (id: string, name: string) => void
  refreshMyTunings: () => void
}

function computeStringAnalysis(
  frequency: number,
  tuning: Tuning,
  manualStringIndex: number | null,
): DisplayAnalysis | null {
  const raw =
    manualStringIndex === null
      ? analyze(frequency, tuning)
      : analyzeString(frequency, tuning, manualStringIndex)
  if (!raw) return null
  return raw.stringIndex === null
    ? { kind: 'unison', ...raw }
    : { kind: 'string', ...raw }
}

function computeAnalysis(
  screen: TunerScreen,
  frequency: number | null,
  tuning: Tuning,
  manualStringIndex: number | null,
): DisplayAnalysis | null {
  if (frequency === null) {
    return null
  }
  if (screen === 'chromatic') {
    return { kind: 'chromatic', ...analyzeChromatic(frequency) }
  }
  return computeStringAnalysis(frequency, tuning, manualStringIndex)
}

function analysisScope(
  screen: TunerScreen,
  tuningId: string,
  manualStringIndex: number | null,
): string {
  if (screen === 'chromatic') {
    return 'chromatic'
  }
  const mode = manualStringIndex === null ? 'auto' : String(manualStringIndex)
  return `strings:${tuningId}:${mode}`
}

function targetPassInput(
  analysis: DisplayAnalysis | null,
  tuning: Tuning,
): TargetPassInput {
  const tuningKey = tuningLockKey(
    tuning.id,
    tuning.strings.map((string) => pitchToMidi(string.pitch)),
  )
  if (analysis?.kind !== 'string') {
    return { tuningKey, stringIndex: null, cents: null }
  }
  return { tuningKey, stringIndex: analysis.stringIndex, cents: analysis.cents }
}

function stringLockInput(
  screen: TunerScreen,
  analysis: DisplayAnalysis | null,
  tuning: Tuning,
  pitchHit: boolean,
): StringLockInput {
  const tuningKey = tuningLockKey(
    tuning.id,
    tuning.strings.map((string) => pitchToMidi(string.pitch)),
  )
  if (screen === 'chromatic' || analysis?.kind !== 'string') {
    return { tuningKey, screen, stringIndex: null, inTune: false }
  }
  return {
    tuningKey,
    screen,
    stringIndex: analysis.stringIndex,
    inTune: analysis.direction === 'in-tune' || pitchHit,
  }
}

function useCapo(open: Tuning) {
  const [position, setPosition] = useState<{
    instrument: Tuning['instrument']
    fret: number
  } | null>(null)
  const limit = useMemo(() => capoLimit(open), [open])
  const fret =
    position?.instrument === open.instrument && position.fret <= limit ? position.fret : 0
  // Saved-tuning deletion and refresh can replace the active instrument too.
  if (position && fret === 0) setPosition(null)
  const tuning = useMemo(() => withCapo(open, fret), [open, fret])
  const change = (next: number) => {
    if (Number.isInteger(next) && next >= 0 && next <= limit)
      setPosition(next === 0 ? null : { instrument: open.instrument, fret: next })
  }
  return { capo: { open, fret, limit, change }, tuning }
}

function useAnalyzedPitch(
  screen: TunerScreen,
  tuning: Tuning,
  manualStringIndex: number | null,
  pitch: ReturnType<typeof usePitch>,
): { analysis: DisplayAnalysis | null; rawAnalysis: DisplayAnalysis | null } {
  const rawAnalysis = computeAnalysis(screen, pitch.frequency, tuning, manualStringIndex)
  const targetKey = tuningLockKey(
    tuning.id,
    tuning.strings.map((string) => pitchToMidi(string.pitch)),
  )
  const scope = analysisScope(screen, targetKey, manualStringIndex)
  const analysis = useStableAnalysis(
    rawAnalysis,
    pitch.clarity,
    pitch.frequency,
    scope,
    screen === 'chromatic' || rawAnalysis?.kind === 'unison'
      ? 'passthrough'
      : 'stabilize',
    pitch.readingId,
  )
  return { analysis, rawAnalysis }
}

export function useTunerState(): TunerState {
  const [screen, setScreen] = useState<TunerScreen>('strings')
  const [open, setTuning] = useState<Tuning>(() => readActiveTuning() ?? defaultTuning())
  const [manualStringIndex, setManualStringIndex] = useState<number | null>(null)
  const pitch = usePitch()

  const { capo, tuning } = useCapo(open)
  const saved = useSavedTunings(open, setTuning, setManualStringIndex)

  const { analysis, rawAnalysis } = useAnalyzedPitch(
    screen,
    tuning,
    manualStringIndex,
    pitch,
  )
  const pitchHit = useTargetPass(targetPassInput(rawAnalysis, tuning))
  const checkedStrings = useStringLock(
    stringLockInput(screen, analysis, tuning, pitchHit),
  )

  const selectTuning = (next: Tuning) => {
    setTuning(next)
    setManualStringIndex(null)
    writeActiveTuning(next)
  }

  const editString = useCallback((index: number, notePitch: Pitch) => {
    setTuning((prev) => withEditedString(prev, index, notePitch))
  }, [])

  return {
    screen,
    setScreen,
    tuning,
    capo,
    pickerTunings: saved.pickerTunings,
    tuningsRevision: saved.tuningsRevision,
    manualStringIndex,
    analysis,
    pitchHit,
    checkedStrings,
    pitch,
    selectTuning,
    selectString: setManualStringIndex,
    editString,
    saveDraft: saved.saveDraft,
    deleteCustom: saved.deleteCustom,
    renameCustom: saved.renameCustom,
    refreshMyTunings: saved.refreshMyTunings,
  }
}

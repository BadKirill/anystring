import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'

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
import { stringWarning, type StringWarning } from '../core/tunings/stringWarning'
import { DRAFT_TUNING_ID } from '../core/tunings/custom'
import { readActiveTuning, writeActiveTuning } from '../storage/customTuningsStore'

import { defaultTuning } from './tuningDefaults'
import { useGuidedTuning } from './useGuidedTuning'
import { useSavedTunings } from './useSavedTunings'
import { useStableAnalysis } from './useStableAnalysis'
import { useStringLock } from './useStringLock'
import { useTargetPass } from './useTargetPass'

export { DRAFT_TUNING_ID }

export type TunerScreen = 'strings' | 'chromatic'

export type DisplayAnalysis =
  | ({ kind: 'string'; warning?: StringWarning | null } & StringAnalysis)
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
  guide: ReturnType<typeof useGuidedTuning>
  screen: TunerScreen
  setScreen: (screen: TunerScreen) => void
  tuning: Tuning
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
  previous?: number,
): DisplayAnalysis | null {
  const raw =
    manualStringIndex === null
      ? analyze(frequency, tuning, previous)
      : analyzeString(frequency, tuning, manualStringIndex)
  if (!raw) return null
  if (manualStringIndex !== null && raw.stringIndex !== null) {
    const warning = stringWarning(tuning, manualStringIndex, raw.cents)
    if (warning) return { kind: 'string', ...raw, warning }
  }
  return raw.stringIndex === null
    ? { kind: 'unison', ...raw }
    : { kind: 'string', ...raw }
}

function computeAnalysis(
  screen: TunerScreen,
  frequency: number | null,
  tuning: Tuning,
  manualStringIndex: number | null,
  previous?: number,
): DisplayAnalysis | null {
  if (frequency === null) {
    return null
  }
  if (screen === 'chromatic') {
    return { kind: 'chromatic', ...analyzeChromatic(frequency) }
  }
  return computeStringAnalysis(frequency, tuning, manualStringIndex, previous)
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
  tuningKey: string,
): TargetPassInput {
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

function useAnalyzedPitch(
  screen: TunerScreen,
  tuning: Tuning,
  manualStringIndex: number | null,
  pitch: ReturnType<typeof usePitch>,
  guided: TunerState['guide']['current'],
): { analysis: DisplayAnalysis | null; pitchHit: boolean } {
  const targetKey = tuningLockKey(
    tuning.id,
    tuning.strings.map((string) => pitchToMidi(string.pitch)),
  )
  const scope = analysisScope(screen, targetKey, manualStringIndex)
  const committed = useRef<{ scope: string; index: number | undefined } | null>(null)
  const previous =
    committed.current?.scope === scope ? committed.current.index : undefined
  const rawAnalysis = computeAnalysis(
    screen,
    guided ? null : pitch.frequency,
    tuning,
    manualStringIndex,
    previous,
  )
  useLayoutEffect(() => {
    committed.current = {
      scope,
      index: rawAnalysis?.kind === 'string' ? rawAnalysis.stringIndex : undefined,
    }
  })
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
  const pitchHit = useTargetPass(targetPassInput(rawAnalysis, scope), pitch.readingId)
  if (guided) {
    return {
      analysis: guided.reading ? { kind: 'string', ...guided.reading } : null,
      pitchHit: false,
    }
  }
  return { analysis, pitchHit }
}

function useTuningControls(
  setTuning: Dispatch<SetStateAction<Tuning>>,
  cancelGuide: () => void,
) {
  const [manual, setManual] = useState<number | null>(null)
  const selectString = useCallback(
    (index: number | null) => {
      cancelGuide()
      setManual(index)
    },
    [cancelGuide],
  )
  const selectTuning = useCallback(
    (next: Tuning) => {
      selectString(null)
      setTuning(next)
      writeActiveTuning(next)
    },
    [selectString, setTuning],
  )

  const editString = useCallback(
    (index: number, notePitch: Pitch) => {
      cancelGuide()
      setTuning((prev) => withEditedString(prev, index, notePitch))
    },
    [cancelGuide, setTuning],
  )

  return { manual, selectString, selectTuning, editString }
}

export function useTunerState(): TunerState {
  const [screen, setScreen] = useState<TunerScreen>('strings')
  const [tuning, setTuning] = useState<Tuning>(
    () => readActiveTuning() ?? defaultTuning(),
  )
  const pitch = usePitch()
  const guide = useGuidedTuning(tuning, pitch, screen === 'strings')
  const { manual, selectTuning, selectString, editString } = useTuningControls(
    setTuning,
    guide.cancel,
  )
  const manualStringIndex = guide.current?.index ?? manual
  const saved = useSavedTunings(tuning, setTuning, selectString)

  const { analysis, pitchHit } = useAnalyzedPitch(
    screen,
    tuning,
    manualStringIndex,
    pitch,
    guide.current,
  )
  const checkedStrings = useStringLock(
    stringLockInput(screen, guide.current ? null : analysis, tuning, pitchHit),
  )

  return {
    screen,
    setScreen,
    guide,
    tuning,
    pickerTunings: saved.pickerTunings,
    tuningsRevision: saved.tuningsRevision,
    manualStringIndex,
    analysis,
    pitchHit,
    checkedStrings: guide.current?.checked ?? checkedStrings,
    pitch,
    selectTuning,
    selectString,
    editString,
    saveDraft: saved.saveDraft,
    deleteCustom: saved.deleteCustom,
    renameCustom: saved.renameCustom,
    refreshMyTunings: saved.refreshMyTunings,
  }
}

import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'

import { usePitch } from '../audio/usePitch'
import { atStandardPitch, pitchesEqual, pitchToMidi, type Pitch } from '../core/music'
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
import { capoLimit, withCapo, type Capo } from '../core/tunings/capo'
import { DRAFT_TUNING_ID } from '../core/tunings/custom'
import { readActiveTuning, writeActiveTuning } from '../storage/customTuningsStore'

import { defaultTuning } from './tuningDefaults'
import { useGuidedTuning } from './useGuidedTuning'
import { usePreferences } from './usePreferences'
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
  checkingIntonation?: boolean
  concertPitchHz: number
  guide: ReturnType<typeof useGuidedTuning>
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
    return `chromatic:${tuningId}`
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
  tuningKey: string,
  pitchHit: boolean,
): StringLockInput {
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
  guided: TunerState['guide']['current'],
  targetKey: string,
): { analysis: DisplayAnalysis | null; pitchHit: boolean } {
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

function useCalibratedPitch(tuning: Tuning) {
  const pitch = usePitch()
  const { concertPitchHz } = usePreferences()
  const calibrated =
    pitch.frequency === null
      ? pitch
      : { ...pitch, frequency: atStandardPitch(pitch.frequency, concertPitchHz) }
  const targetKey = tuningLockKey(
    `${tuning.id}:${String(concertPitchHz)}`,
    tuning.strings.map((string) => pitchToMidi(string.pitch)),
  )
  return { pitch, calibrated, targetKey, concertPitchHz }
}

// Exclude the final measurement from tuning until a fresh microphone reading arrives.
function useTuningPitch(pitch: TunerState['pitch'], checking: boolean) {
  const last = useRef<number | null>(null)
  const muted = checking || last.current === pitch.readingId
  useLayoutEffect(() => {
    last.current = muted ? (pitch.readingId ?? null) : null
  }, [muted, pitch.readingId])
  return muted ? { ...pitch, frequency: null, clarity: null } : pitch
}
export function useTunerState(checkingIntonation = false): TunerState {
  const [screen, setScreen] = useState<TunerScreen>('strings')
  const [open, setTuning] = useState<Tuning>(() => readActiveTuning() ?? defaultTuning())
  const { capo, tuning } = useCapo(open)
  const { pitch, calibrated, targetKey, concertPitchHz } = useCalibratedPitch(tuning)
  const guide = useGuidedTuning(tuning, calibrated, screen === 'strings', concertPitchHz)
  const { manual, selectTuning, selectString, editString } = useTuningControls(
    setTuning,
    guide.cancel,
  )
  const manualStringIndex = guide.current?.index ?? manual
  const saved = useSavedTunings(open, setTuning, selectString)

  const { analysis, pitchHit } = useAnalyzedPitch(
    screen,
    tuning,
    manualStringIndex,
    useTuningPitch(calibrated, checkingIntonation),
    guide.current,
    targetKey,
  )
  const checkedStrings = useStringLock(
    stringLockInput(screen, guide.current ? null : analysis, targetKey, pitchHit),
  )

  return {
    screen,
    checkingIntonation,
    concertPitchHz,
    setScreen,
    guide,
    tuning,
    capo,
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

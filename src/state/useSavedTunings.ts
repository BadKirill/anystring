import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'

import type { Tuning } from '../core/tunings'
import { isSavedCustomTuning } from '../core/tunings/custom'
import {
  mergePickerTunings,
  migrateLegacyTunings,
  readCustomTunings,
  readSavedSnapshot,
} from '../storage/customTuningsStore'

import {
  createDeleteCustomHandler,
  createRenameCustomHandler,
  createSaveDraftHandler,
} from './customTuningActions'
import { defaultTuning } from './tuningDefaults'

function useRefreshTunings(
  tuning: Tuning,
  setTuning: Dispatch<SetStateAction<Tuning>>,
  setSavedTunings: Dispatch<SetStateAction<Tuning[]>>,
  bumpTunings: () => void,
  setManualStringIndex?: (index: null) => void,
) {
  return useCallback(() => {
    const stored = readSavedSnapshot()
    if (stored) {
      setSavedTunings(stored)
      if (isSavedCustomTuning(tuning)) {
        const current = stored.find((entry) => entry.id === tuning.id)
        if (!current) {
          setManualStringIndex?.(null)
        }
        setTuning(current ?? defaultTuning())
      }
    }
    bumpTunings()
  }, [bumpTunings, setTuning, tuning, setManualStringIndex, setSavedTunings])
}

export function useSavedTunings(
  tuning: Tuning,
  setTuning: Dispatch<SetStateAction<Tuning>>,
  setManualStringIndex?: (index: null) => void,
) {
  const [savedTunings, setSavedTunings] = useState<Tuning[]>(() => readCustomTunings())
  const [tuningsRevision, bumpTunings] = useReducer((n: number) => n + 1, 0)

  const pickerTunings = useMemo(
    () => mergePickerTunings(savedTunings, tuning),
    [savedTunings, tuning],
  )

  useEffect(migrateLegacyTunings, [])

  const refreshMyTunings = useRefreshTunings(
    tuning,
    setTuning,
    setSavedTunings,
    bumpTunings,
    setManualStringIndex,
  )

  const saveDraft = useCallback(
    (name: string) => {
      createSaveDraftHandler(tuning, setTuning, setSavedTunings, bumpTunings)(name)
    },
    [bumpTunings, setTuning, tuning],
  )

  const deleteCustom = useCallback(
    (id: string) => {
      if (tuning.id === id) {
        setManualStringIndex?.(null)
      }
      createDeleteCustomHandler(setTuning, setSavedTunings, bumpTunings)(id)
    },
    [bumpTunings, setTuning, tuning.id, setManualStringIndex],
  )

  const renameCustom = useCallback(
    (id: string, name: string) => {
      createRenameCustomHandler(setTuning, setSavedTunings, bumpTunings)(id, name)
    },
    [bumpTunings, setTuning],
  )

  return {
    pickerTunings,
    tuningsRevision,
    saveDraft,
    deleteCustom,
    renameCustom,
    refreshMyTunings,
  }
}

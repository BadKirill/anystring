import { useState } from 'react'

import { playReferencePitch } from '../audio/referenceTone'
import {
  MAX_OCTAVE,
  MIN_OCTAVE,
  NOTE_NAMES,
  type NoteName,
  type Pitch,
} from '../core/music'
import type { Instrument } from '../core/tunings'
import { usePreferences } from '../state/usePreferences'
import { Sheet } from './Sheet'
import { useUi } from './useUi'

const OCTAVES = Array.from(
  { length: MAX_OCTAVE - MIN_OCTAVE + 1 },
  (_, index) => MIN_OCTAVE + index,
)

function preview(pitch: Pitch, instrument: Instrument): void {
  playReferencePitch(pitch, instrument).catch(() => undefined)
}

interface NotePickerProps {
  openStrings?: boolean
  initial: Pitch
  instrument: Instrument
  onConfirm: (pitch: Pitch) => void
  onClose: () => void
}

function ChipGrid<T extends string | number>({
  values,
  selected,
  onPick,
}: {
  values: readonly T[]
  selected: T
  onPick: (value: T) => void
}) {
  return (
    <div className="note-grid">
      {values.map((value) => (
        <button
          key={value}
          aria-pressed={value === selected}
          type="button"
          className={value === selected ? 'chip chip-selected' : 'chip'}
          onClick={() => {
            onPick(value)
          }}
        >
          {value}
        </button>
      ))}
    </div>
  )
}

export function NotePicker({
  openStrings,
  initial,
  instrument,
  onConfirm,
  onClose,
}: NotePickerProps) {
  const ui = useUi()
  const noteSound = usePreferences().noteSound
  const [note, setNote] = useState<NoteName>(initial.note)
  const [octave, setOctave] = useState<number>(initial.octave)

  const pickNote = (next: NoteName) => {
    setNote(next)
    if (noteSound) {
      preview({ note: next, octave }, instrument)
    }
  }
  const pickOctave = (next: number) => {
    setOctave(next)
    if (noteSound) {
      preview({ note, octave: next }, instrument)
    }
  }

  return (
    <Sheet title={ui.pickNote} onClose={onClose}>
      {openStrings && <p className="about-text">{ui.openStrings}</p>}
      <ChipGrid values={NOTE_NAMES} selected={note} onPick={pickNote} />
      <h3>{ui.octave}</h3>
      <ChipGrid values={OCTAVES} selected={octave} onPick={pickOctave} />
      <div className="sheet-actions">
        <button
          type="button"
          className="button-primary button-full"
          onClick={() => {
            onConfirm({ note, octave })
          }}
        >
          {ui.done}
        </button>
      </div>
    </Sheet>
  )
}

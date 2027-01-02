import { useEffect, useMemo, useState } from 'react'

import { formatPitch } from '../core/music'
import {
  INSTRUMENTS,
  presetsFor,
  toggleExpandedInstruments,
  type Instrument,
  type Tuning,
} from '../core/tunings'
import { appearsInPicker } from '../core/tunings/custom'
import { mergePickerTunings } from '../storage/customTuningsStore'
import { CustomTuningList } from './CustomTuningList'
import { Sheet } from './Sheet'
import { TextField } from './TextField'
import type { UiCopy } from './strings'
import { useUi } from './useUi'

import type { Capo } from '../core/tunings/capo'
import { CapoControl } from './CapoControl'
interface PresetPickerProps {
  capo?: Capo
  onIntonation?: () => void
  customTunings: Tuning[]
  activeTuning: Tuning
  canSaveDraft: boolean
  onSelect: (tuning: Tuning) => void
  onSaveDraft: (name: string) => void
  onDeleteCustom: (id: string) => void
  onRenameCustom: (id: string, name: string) => void
  onClose: () => void
}

function PresetRow({
  tuning,
  onSelect,
}: {
  tuning: Tuning
  onSelect: (tuning: Tuning) => void
}) {
  return (
    <button
      type="button"
      className="list-row instrument-preset"
      onClick={() => {
        onSelect(tuning)
      }}
    >
      <span className="list-row-title">{tuning.name}</span>
      <span className="list-row-subtitle">
        {tuning.strings.map((s) => formatPitch(s.pitch)).join(' ')}
      </span>
    </button>
  )
}

function SaveDraftField({ onSave }: { onSave: (name: string) => void }) {
  const ui = useUi()
  const [name, setName] = useState('')

  const submit = () => {
    const trimmed = name.trim()
    if (trimmed !== '') {
      onSave(trimmed)
      setName('')
    }
  }

  return (
    <div className="save-draft-block">
      <p className="hint hint-muted">{ui.saveHint}</p>
      <div className="save-draft-row">
        <TextField
          value={name}
          placeholder={ui.namePlaceholder}
          onChange={setName}
          onSubmit={submit}
        />
        <button
          type="button"
          className="button-primary save-draft-button"
          aria-label={ui.save}
          onClick={submit}
        >
          {ui.save}
        </button>
      </div>
    </div>
  )
}

function instrumentLabel(instrument: Instrument, ui: UiCopy): string {
  const labels: Record<Instrument, string> = {
    guitar: ui.guitar,
    bass: ui.bass,
    ukulele: ui.ukulele,
    violin: ui.violin,
    viola: ui.viola,
    cello: ui.cello,
    'double-bass': ui.doubleBass,
  }
  return labels[instrument]
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function useExpandedInstruments(activeInstrument: Instrument): {
  isExpanded: (instrument: Instrument) => boolean
  toggle: (instrument: Instrument) => void
} {
  const [open, setOpen] = useState<readonly Instrument[]>(() =>
    prefersReducedMotion() ? [activeInstrument] : [],
  )
  useEffect(() => {
    if (prefersReducedMotion()) {
      return
    }
    const frame = requestAnimationFrame(() => {
      setOpen((current) => (current.length === 0 ? [activeInstrument] : current))
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [activeInstrument])
  return {
    isExpanded: (instrument: Instrument) => open.includes(instrument),
    toggle: (instrument: Instrument) => {
      setOpen((current) => toggleExpandedInstruments(current, instrument))
    },
  }
}

function InstrumentHeader({
  instrument,
  expanded,
  activeName,
  panelId,
  onToggle,
}: {
  instrument: Instrument
  expanded: boolean
  activeName: string | null
  panelId: string
  onToggle: () => void
}) {
  const label = instrumentLabel(instrument, useUi())
  return (
    <button
      type="button"
      className="list-row instrument-header"
      aria-expanded={expanded}
      aria-controls={expanded ? panelId : undefined}
      aria-label={label}
      onClick={onToggle}
    >
      <span className="instrument-header-text">
        <span className="list-row-title">{label}</span>
        {activeName !== null && <span className="list-row-subtitle">{activeName}</span>}
      </span>
      <span className="instrument-chevron" aria-hidden="true" />
    </button>
  )
}

function InstrumentPresetPanel({
  instrument,
  collapsed,
  onSelect,
}: {
  instrument: Instrument
  collapsed: boolean
  onSelect: (tuning: Tuning) => void
}) {
  return (
    <div
      id={`presets-${instrument}`}
      className="instrument-presets"
      aria-hidden={collapsed}
      inert={collapsed}
    >
      {presetsFor(instrument).map((tuning) => (
        <PresetRow key={tuning.id} tuning={tuning} onSelect={onSelect} />
      ))}
    </div>
  )
}

function InstrumentPresetGroup({
  instrument,
  expanded,
  activeName,
  onToggle,
  onSelect,
}: {
  instrument: Instrument
  expanded: boolean
  activeName: string | null
  onToggle: () => void
  onSelect: (tuning: Tuning) => void
}) {
  const panelId = `presets-${instrument}`
  return (
    <div
      className={expanded ? 'instrument-group instrument-group-open' : 'instrument-group'}
    >
      <InstrumentHeader
        instrument={instrument}
        expanded={expanded}
        activeName={activeName}
        panelId={panelId}
        onToggle={onToggle}
      />
      <div className="instrument-panel-inner">
        <InstrumentPresetPanel
          instrument={instrument}
          collapsed={!expanded}
          onSelect={onSelect}
        />
      </div>
    </div>
  )
}

function InstrumentPresetList({
  activeTuning,
  onSelect,
}: {
  activeTuning: Tuning
  onSelect: (tuning: Tuning) => void
}) {
  const { isExpanded, toggle } = useExpandedInstruments(activeTuning.instrument)

  return (
    <div className="instrument-list">
      {INSTRUMENTS.map((instrument) => (
        <InstrumentPresetGroup
          key={instrument}
          instrument={instrument}
          expanded={isExpanded(instrument)}
          activeName={activeTuning.instrument === instrument ? activeTuning.name : null}
          onToggle={() => {
            toggle(instrument)
          }}
          onSelect={onSelect}
        />
      ))}
    </div>
  )
}

export function PresetPicker({
  capo,
  customTunings,
  activeTuning,
  canSaveDraft,
  onSelect,
  onSaveDraft,
  onDeleteCustom,
  onRenameCustom,
  onClose,
  onIntonation,
}: PresetPickerProps) {
  const ui = useUi()
  const myTunings = useMemo(
    () => mergePickerTunings(customTunings, activeTuning),
    [activeTuning, customTunings],
  )

  return (
    <Sheet title={ui.tunings} onClose={onClose} tall>
      {capo && <CapoControl capo={capo} />}
      {onIntonation &&
        ['guitar', 'bass', 'ukulele'].includes(activeTuning.instrument) && (
          <button className="button-secondary" type="button" onClick={onIntonation}>
            {ui.intonation}
          </button>
        )}
      {canSaveDraft && (
        <>
          <h3>{ui.saveCurrent}</h3>
          <SaveDraftField onSave={onSaveDraft} />
        </>
      )}
      <CustomTuningList
        tunings={myTunings}
        showEmptyHint={!appearsInPicker(activeTuning)}
        onSelect={onSelect}
        onDelete={onDeleteCustom}
        onRename={onRenameCustom}
      />
      <InstrumentPresetList activeTuning={activeTuning} onSelect={onSelect} />
    </Sheet>
  )
}

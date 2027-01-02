import { memo, useCallback, useState } from 'react'

import './App.css'
import { AboutSheet } from './components/AboutSheet'
import { GuideButton, GuidedHint } from './components/GuidedHint'
import { IntonationSheet } from './components/IntonationSheet'
import { InstallHint } from './components/InstallHint'
import { NotePicker } from './components/NotePicker'
import { PresetPicker } from './components/PresetPicker'
import { PrivacyNotice } from './components/PrivacyNotice'
import { ReviewPrompt } from './components/ReviewPrompt'
import { StringGuard } from './components/StringGuard'
import type { UsageTelemetry } from './state/useUsageTelemetry'
import { StringList } from './components/StringList'
import { TuneDirectionHint } from './components/TuneDirectionHint'
import { TunerGauge } from './components/TunerGauge'
import { useUi } from './components/useUi'
import { layoutDataset, layoutStyle, useTunerLayout } from './components/useTunerLayout'
import { A4_FREQUENCY_HZ, formatPitch } from './core/music'
import {
  DRAFT_TUNING_ID,
  useTunerState,
  type DisplayAnalysis,
  type TunerScreen,
  type TunerState,
} from './state/appState'
import { useDocumentPreferences } from './state/usePreferences'
import { useUsageTelemetry } from './state/useUsageTelemetry'

type Modal =
  | { kind: 'none' }
  | { kind: 'presets' }
  | { kind: 'intonation' }
  | { kind: 'settings' }
  | { kind: 'edit'; index: number }

function gaugeCentsFor(analysis: DisplayAnalysis | null): number | null {
  if (!analysis) {
    return null
  }

  if (analysis.kind === 'string' && analysis.direction === 'in-tune') {
    return 0
  }
  return analysis.cents
}

function gaugeTargetLabel(
  state: TunerState,
  analysis: DisplayAnalysis | null,
): string | null {
  if (analysis && analysis.kind !== 'string') {
    return formatPitch(analysis.pitch)
  }
  const targetIndex = state.manualStringIndex ?? analysis?.stringIndex ?? null
  if (targetIndex === null) {
    return null
  }
  const targetString = state.tuning.strings[targetIndex]
  return targetString ? formatPitch(targetString.pitch) : null
}

function ScreenTabs({ state }: { state: TunerState }) {
  const ui = useUi()
  const tabs: { id: TunerScreen; label: string }[] = [
    { id: 'strings', label: ui.screenStrings },
    { id: 'chromatic', label: ui.screenChromatic },
  ]
  return (
    <div className="screen-tabs" role="tablist" aria-label={ui.appName}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={state.screen === tab.id}
          className={state.screen === tab.id ? 'chip chip-selected' : 'chip'}
          onClick={() => {
            state.setScreen(tab.id)
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

function SettingsIcon() {
  return (
    <svg className="settings-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.2 7.2 0 0 0-1.63-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.22-1.14.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.83 15.52a.5.5 0 0 0-.12.64l1.92 3.32c.14.23.41.32.64.22l2.39-.96c.49.4 1.04.72 1.63.94l.36 2.54c.05.24.26.42.5.42h3.84c.24 0 .45-.18.5-.42l.36-2.54c.59-.22 1.14-.54 1.63-.94l2.39.96c.23.1.5 0 .64-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z"
      />
    </svg>
  )
}

function SettingsButton({ onClick }: { onClick: () => void }) {
  const ui = useUi()
  return (
    <button
      type="button"
      className="settings-button"
      aria-label={ui.settings}
      onClick={onClick}
    >
      <SettingsIcon />
    </button>
  )
}

function Header({
  state,
  onOpenPresets,
  onOpenSettings,
}: {
  state: TunerState
  onOpenPresets: () => void
  onOpenSettings: () => void
}) {
  const ui = useUi()
  return (
    <header className="app-header">
      <div>
        <h1 className="app-title">{ui.appName}</h1>
        {state.concertPitchHz !== A4_FREQUENCY_HZ && (
          <span className="concert-indicator">
            A4 = {state.concertPitchHz} {ui.hertz}
          </span>
        )}
      </div>
      <div className="header-actions">
        {state.screen === 'chromatic' ? (
          <span className="screen-label">{ui.screenChromatic}</span>
        ) : (
          <button type="button" className="tuning-picker-button" onClick={onOpenPresets}>
            {state.tuning.name}
            {state.capo?.fret ? ' · ' + ui.capo + ' ' + String(state.capo.fret) : null}
          </button>
        )}
        <SettingsButton onClick={onOpenSettings} />
      </div>
    </header>
  )
}

function ModeControls({ state }: { state: TunerState }) {
  const ui = useUi()
  const listening = state.pitch.status === 'listening'
  const starting = state.pitch.status === 'starting'
  const canStop = starting || listening
  const stopLabel = starting ? ui.cancelStart : ui.stopListening
  const listenButton = (
    <button
      type="button"
      className={canStop ? 'button-secondary' : 'button-primary'}
      onClick={canStop ? state.pitch.stop : state.pitch.start}
    >
      {canStop ? stopLabel : ui.startListening}
    </button>
  )
  if (state.screen === 'chromatic') {
    return <div className="mode-row">{listenButton}</div>
  }
  const auto = state.manualStringIndex === null
  return (
    <div className={listening ? 'mode-row guided-actions' : 'mode-row'}>
      <button
        type="button"
        className={auto ? 'chip chip-selected' : 'chip'}
        aria-pressed={auto}
        onClick={() => {
          state.selectString(null)
        }}
      >
        {ui.auto}
      </button>
      {listening && <GuideButton guide={state.guide} />}
      {listenButton}
    </div>
  )
}

interface ModalProps {
  state: TunerState
  modal: Modal
  onIntonation: () => void
  onClose: () => void
}

function Modals({ state, modal, onIntonation, onClose }: ModalProps) {
  if (modal.kind === 'presets') {
    return (
      <PresetPicker
        onIntonation={onIntonation}
        key={state.tuningsRevision}
        customTunings={state.pickerTunings}
        capo={state.capo}
        activeTuning={state.capo?.open ?? state.tuning}
        canSaveDraft={state.tuning.id === DRAFT_TUNING_ID}
        onSelect={(tuning) => {
          state.selectTuning(tuning)
          onClose()
        }}
        onSaveDraft={state.saveDraft}
        onDeleteCustom={state.deleteCustom}
        onRenameCustom={state.renameCustom}
        onClose={onClose}
      />
    )
  }
  if (modal.kind === 'edit') {
    const string = (state.capo?.open ?? state.tuning).strings[modal.index]
    if (!string) {
      return null
    }
    return (
      <NotePicker
        openStrings={Boolean(state.capo?.fret)}
        initial={string.pitch}
        instrument={state.tuning.instrument}
        onConfirm={(pitch) => {
          state.editString(modal.index, pitch)
          onClose()
        }}
        onClose={onClose}
      />
    )
  }
  return null
}

const StringRail = memo(StringList)
const Gauge = memo(TunerGauge)

function StringsExtras({
  state,
  setModal,
}: {
  state: TunerState
  setModal: (modal: Modal) => void
}) {
  const onEdit = useCallback(
    (index: number) => {
      setModal({ kind: 'edit', index })
    },
    [setModal],
  )
  const { tuning, analysis, manualStringIndex } = state
  const targetIndex =
    manualStringIndex ?? (analysis?.kind === 'string' ? analysis.stringIndex : null)
  return (
    <StringRail
      tuning={tuning}
      activeIndex={targetIndex}
      manualIndex={state.guide.current ? null : manualStringIndex}
      checked={state.checkedStrings}
      onSelect={state.selectString}
      onEdit={onEdit}
    />
  )
}

function AppHeader({
  state,
  setModal,
}: {
  state: TunerState
  setModal: (modal: Modal) => void
}) {
  return (
    <Header
      state={state}
      onOpenPresets={() => {
        state.guide.cancel()
        state.refreshMyTunings()
        setModal({ kind: 'presets' })
      }}
      onOpenSettings={() => {
        state.guide.cancel()
        setModal({ kind: 'settings' })
      }}
    />
  )
}

function ReadingHint({ state }: { state: TunerState }) {
  const { pitch, analysis, manualStringIndex } = state
  const chromatic = state.screen === 'chromatic'
  return state.guide.current ? (
    <GuidedHint step={state.guide.current} tuning={state.tuning} advice={pitch.advice} />
  ) : (
    <TuneDirectionHint
      pitch={pitch}
      analysis={analysis}
      tuning={state.tuning}
      manualMode={manualStringIndex !== null}
      chromatic={chromatic}
    />
  )
}

function Reading({
  state,
  track,
}: {
  state: TunerState
  track: UsageTelemetry['track']
}) {
  const { analysis, pitch, manualStringIndex, screen, tuning } = state
  const chromatic = screen === 'chromatic'
  const reading = (
    <>
      <Gauge
        cents={gaugeCentsFor(analysis)}
        targetLabel={gaugeTargetLabel(state, analysis)}
        inTune={analysis?.direction === 'in-tune'}
        chromatic={chromatic}
      />
      <ReadingHint state={state} />
    </>
  )
  if (
    manualStringIndex === null ||
    analysis?.kind !== 'string' ||
    pitch.status !== 'listening'
  )
    return reading
  const warning = analysis.warning
  if (!warning) return reading
  const target = gaugeTargetLabel(state, analysis) ?? ''
  return (
    <StringGuard
      key={[tuning.id, manualStringIndex, target, warning.semitones].join('/')}
      target={target}
      reason={warning.reason}
      instrument={tuning.instrument}
      track={track}
    >
      {reading}
    </StringGuard>
  )
}

function TunerSheets({
  state,
  modal,
  setModal,
  track,
}: {
  state: TunerState
  modal: Modal
  setModal: (modal: Modal) => void
  track: ReturnType<typeof useUsageTelemetry>['track']
}) {
  const closeModal = () => {
    setModal({ kind: 'none' })
  }
  return (
    <>
      {state.screen !== 'chromatic' && (
        <Modals
          state={state}
          modal={modal}
          onClose={closeModal}
          onIntonation={() => {
            setModal({ kind: 'intonation' })
          }}
        />
      )}
      {modal.kind === 'intonation' && (
        <IntonationSheet
          key={state.concertPitchHz}
          tuning={state.capo?.open ?? state.tuning}
          concertPitchHz={state.concertPitchHz}
          removeCapo={Boolean(state.capo?.fret)}
          pitch={state.pitch}
          onClose={closeModal}
          track={track}
        />
      )}
      {modal.kind === 'settings' && <AboutSheet onClose={closeModal} />}
    </>
  )
}

function App() {
  useDocumentPreferences()
  const [modal, setModal] = useState<Modal>({ kind: 'none' })
  const state = useTunerState(modal.kind === 'intonation')
  const usage = useUsageTelemetry(state)
  const chromatic = state.screen === 'chromatic'
  const layout = useTunerLayout(chromatic ? 1 : 2)
  const strings = !chromatic && <StringsExtras state={state} setModal={setModal} />

  return (
    <div className="app" style={layoutStyle(layout)} {...layoutDataset(layout)}>
      <div className="layout-primary">
        <PrivacyNotice />
        <InstallHint />
        {usage.webReviewVisible && <ReviewPrompt onClose={usage.dismissWebReview} />}
        <AppHeader state={state} setModal={setModal} />
        <ScreenTabs state={state} />
        <ModeControls state={state} />
        <Reading state={state} track={usage.track} />
        {layout.kind === 'split' ? null : strings}
      </div>
      {layout.kind === 'split' ? <div className="layout-secondary">{strings}</div> : null}
      <TunerSheets state={state} modal={modal} setModal={setModal} track={usage.track} />
    </div>
  )
}

export default App

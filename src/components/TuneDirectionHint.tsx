import { formatPitch } from '../core/music'
import type { ChromaticAnalysis, StringAnalysis, Tuning } from '../core/tunings'
import type { MicError } from '../audio/micStream'
import type { PitchState } from '../audio/usePitch'
import type { DisplayAnalysis } from '../state/appState'
import type { UiCopy } from './strings'
import { useUi } from './useUi'

interface TuneDirectionHintProps {
  pitch: PitchState
  analysis: DisplayAnalysis | null
  tuning: Tuning
  manualMode: boolean
  chromatic: boolean
}

type HintView =
  { tone: 'error' | 'normal' | 'muted' | 'in-tune'; text: string } | { tone: 'empty' }

function formatCentsOffset(cents: number): string {
  const rounded = Math.round(cents)
  if (rounded > 0) {
    return `+${String(rounded)}¢`
  }
  return `${String(rounded)}¢`
}

function micErrorText(error: MicError, ui: UiCopy): string {
  const text: Record<MicError, string> = {
    'permission-denied': ui.micDenied,
    'no-microphone': ui.micMissing,
    unavailable: ui.micUnavailable,
  }
  return text[error]
}

function stringDirectionText(
  analysis: StringAnalysis,
  tuning: Tuning,
  ui: UiCopy,
): string {
  const string = tuning.strings[analysis.stringIndex]
  if (!string) {
    return ''
  }
  const label = `${ui.stringWord} ${String(analysis.stringIndex + 1)} (${formatPitch(string.pitch)})`
  if (analysis.direction === 'in-tune') {
    return `${label}: ${ui.inTune}`
  }
  return `${label}: ${analysis.direction === 'tighten' ? ui.tighten : ui.loosen}`
}

function chromaticDirectionText(analysis: ChromaticAnalysis, ui: UiCopy): string {
  const note = formatPitch(analysis.pitch)
  if (analysis.direction === 'in-tune') {
    return `${note} · ${ui.chromaticCentered}`
  }
  const side = analysis.direction === 'tighten' ? ui.chromaticFlat : ui.chromaticSharp
  return `${note} · ${formatCentsOffset(analysis.cents)} · ${side}`
}

function analysisHint(analysis: DisplayAnalysis, tuning: Tuning, ui: UiCopy): HintView {
  if (analysis.kind === 'unison') {
    const positions = analysis.candidates.map((index) => index + 1).join(', ')
    return { tone: 'normal', text: `${ui.choosePlayedString} (${positions})` }
  }
  const text =
    analysis.kind === 'string'
      ? stringDirectionText(analysis, tuning, ui)
      : chromaticDirectionText(analysis, ui)
  return {
    tone: analysis.direction === 'in-tune' ? 'in-tune' : 'normal',
    text,
  }
}

function idleListeningText(chromatic: boolean, manualMode: boolean, ui: UiCopy): string {
  if (chromatic) {
    return ui.playANote
  }
  return manualMode ? ui.playSelectedString : ui.playAnyString
}

function pitchStatusHint(
  pitch: PitchState,
  analysis: DisplayAnalysis | null,
  chromatic: boolean,
  manualMode: boolean,
  ui: UiCopy,
): HintView | null {
  if (pitch.issue === 'busy') return { tone: 'error', text: ui.micBusy }
  if (pitch.issue === 'stalled') return { tone: 'error', text: ui.micStalled }
  if (pitch.status === 'error' && pitch.error) {
    return { tone: 'error', text: micErrorText(pitch.error, ui) }
  }
  if (pitch.status === 'starting') {
    return { tone: 'normal', text: ui.starting }
  }
  if (pitch.status === 'listening' && !analysis) {
    return {
      tone: 'normal',
      text: pitch.advice
        ? ui[pitch.advice]
        : idleListeningText(chromatic, manualMode, ui),
    }
  }
  return null
}

function resolveHint(props: TuneDirectionHintProps, ui: UiCopy): HintView {
  const { pitch, analysis, tuning, manualMode, chromatic } = props
  const fromPitch = pitchStatusHint(pitch, analysis, chromatic, manualMode, ui)
  if (fromPitch) {
    return fromPitch
  }
  if (analysis) {
    return analysisHint(analysis, tuning, ui)
  }
  if (chromatic) {
    return { tone: 'empty' }
  }
  return { tone: 'muted', text: ui.tapAgainToEdit }
}

function hintClassName(tone: HintView['tone']): string {
  if (tone === 'error') {
    return 'hint hint-error'
  }
  if (tone === 'in-tune') {
    return 'hint hint-in-tune'
  }
  if (tone === 'muted' || tone === 'empty') {
    return 'hint hint-muted'
  }
  return 'hint'
}

export function TuneDirectionHint(props: TuneDirectionHintProps) {
  const ui = useUi()
  const clipping = props.pitch.issue === 'clipping'
  const view = resolveHint(props, ui)
  if (view.tone === 'empty') {
    return <p className={hintClassName(view.tone)} aria-hidden="true" />
  }

  return (
    <p
      className={hintClassName(view.tone)}
      role={view.tone === 'error' ? 'alert' : undefined}
    >
      {clipping ? (
        <>
          {props.analysis && (
            <>
              <span>{view.text}</span>
              <br />
            </>
          )}
          <span className="hint-muted" role="status">
            {ui.micClipping}
          </span>
        </>
      ) : (
        view.text
      )}
    </p>
  )
}

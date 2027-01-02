import { useEffect, useReducer, useRef } from 'react'
import { onAppResume } from '../audio/appResume'
import type { AnalyticsEvent } from '../core/analytics'
import { MAX_OCTAVE, formatPitch, pitchToFrequency } from '../core/music'
import type { Tuning } from '../core/tunings'
import {
  beginCheck,
  measureIntonation,
  verdict,
  type Intonation,
} from '../core/tunings/intonation'
import type { TunerState } from '../state/appState'
import { Sheet } from './Sheet'
import type { UiCopy } from './strings'
import { useUi } from './useUi'

interface Props {
  concertPitchHz?: number
  removeCapo?: boolean
  tuning: Tuning
  pitch: TunerState['pitch']
  track: (event: AnalyticsEvent) => void
  onClose: () => void
}

interface Panel {
  index: number
  check: Intonation
  history: Partial<Record<number, number[]>>
}
type Action =
  | { kind: 'select'; index: number }
  | { kind: 'reset' }
  | { kind: 'read'; hz: number | null; target: number; now: number }

function update(state: Panel, action: Action): Panel {
  const { index, history, check } = state
  if (action.kind === 'select')
    return { index: action.index, history, check: beginCheck(history[action.index]) }
  if (action.kind === 'reset') return { ...state, check: beginCheck(history[index]) }
  const next = measureIntonation(check, action.target, action.hz, action.now)
  if (next === check) return state
  if (next.stage === 'done')
    return { index, check: next, history: { ...history, [index]: next.results } }
  return { ...state, check: next }
}

function useCheck({ tuning, pitch, concertPitchHz }: Props) {
  const [state, send] = useReducer(update, { index: 0, check: beginCheck(), history: {} })
  const { frequency, readingId, status } = pitch
  const seen = useRef(readingId)
  const selected = tuning.strings[state.index]?.pitch
  const target =
    selected && selected.octave < MAX_OCTAVE
      ? pitchToFrequency(selected, concertPitchHz)
      : null
  useEffect(
    () =>
      onAppResume(() => {
        send({ kind: 'reset' })
      }),
    [],
  )
  useEffect(() => {
    if (status !== 'listening') {
      send({ kind: 'reset' })
      return
    }
    if (!target || seen.current === readingId || document.visibilityState === 'hidden')
      return
    seen.current = readingId
    send({ kind: 'read', target, hz: frequency, now: performance.now() })
  }, [target, frequency, readingId, status])
  return { state, send, target }
}

function useCheckEvents({ tuning, track }: Props, { index, check }: Panel) {
  const previous = useRef('')
  const instrument = tuning.instrument
  const { stage, results } = check
  useEffect(() => {
    const mark = String(index) + '/' + stage
    if (previous.current === mark) return
    previous.current = mark
    if (stage === 'done') {
      track({
        type: 'intonation.check',
        instrument,
        step: 'result',
        outcome: verdict(results),
      })
    } else {
      track({ type: 'intonation.check', instrument, step: stage })
    }
  }, [index, stage, instrument, track, results])
}

function delta(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return (rounded > 0 ? '+' : '') + rounded.toFixed(1) + ' ¢'
}

function instruction(check: Intonation, ui: UiCopy) {
  if (check.waiting) return ui.muteForCheck
  if (check.stage === 'done') return ui[verdict(check.results)]
  return ui[check.stage]
}

function detail(check: Intonation, ui: UiCopy) {
  if (check.waiting) return ui.releaseForCheck
  if (check.stage === 'done') return check.results.map(delta).join('  ·  ')
  if (check.advice === 'retune') return ui.retuneOpen
  if (check.advice === 'check-note') return ui.checkNote
  if (check.advice === 'steady') return ui.holdForCheck
  return { open: ui.openHelp, harmonic: ui.harmonicHelp, fretted: ui.frettedHelp }[
    check.stage
  ]
}

function Targets({
  state,
  tuning,
  select,
}: {
  state: Panel
  tuning: Tuning
  select: (i: number) => void
}) {
  const ui = useUi()
  return (
    <div className="intonation-targets" role="group" aria-label={ui.screenStrings}>
      {tuning.strings.map(({ pitch }, i) => {
        const active = state.index === i
        const label = String(i + 1) + ' ' + formatPitch(pitch)
        const results = state.history[i] ?? []
        const last = results[results.length - 1]
        return (
          <button
            type="button"
            key={i}
            aria-label={label}
            aria-pressed={active}
            className={active ? 'chip chip-selected' : 'chip'}
            onClick={() => {
              if (!active) select(i)
            }}
          >
            {label}
            {last !== undefined && (
              <small>
                {delta(last)} · {ui[verdict(results)]}
              </small>
            )}
          </button>
        )
      })}
    </div>
  )
}

function MicAction({ pitch }: { pitch: Props['pitch'] }) {
  const ui = useUi()
  if (pitch.status === 'starting') return <p>{ui.starting}</p>
  if (pitch.status === 'listening')
    return (
      <button className="button-secondary" type="button" onClick={pitch.stop}>
        {ui.stopListening}
      </button>
    )
  return (
    <>
      {pitch.error && <p role="alert">{ui.micUnavailable}</p>}
      <button type="button" className="button-primary" onClick={pitch.start}>
        {ui.startListening}
      </button>
    </>
  )
}

function Step({ check }: { check: Intonation }) {
  const ui = useUi()
  return (
    <div className="intonation-step" role="status">
      <strong>{instruction(check, ui)}</strong>
      <p>{detail(check, ui)}</p>
    </div>
  )
}

export function IntonationSheet(props: Props) {
  const ui = useUi()
  const { state, send, target } = useCheck(props)
  const { tuning, onClose, pitch, track } = props
  useCheckEvents(props, state)
  const log = (step: 'repeat' | 'close') => {
    track({ type: 'intonation.check', step, instrument: tuning.instrument })
  }
  return (
    <Sheet
      title={ui.intonation}
      onClose={() => {
        log('close')
        onClose()
      }}
      tall
    >
      {props.removeCapo && <p>{ui.removeCapo}</p>}
      <Targets
        state={state}
        tuning={tuning}
        select={(index) => {
          send({ kind: 'select', index })
        }}
      />
      {target === null ? (
        <p role="alert">{ui.outOfRange}</p>
      ) : (
        pitch.status === 'listening' && (
          <>
            <Step check={state.check} />
            {state.check.stage === 'done' && (
              <button
                type="button"
                className="button-primary"
                onClick={() => {
                  log('repeat')
                  send({ kind: 'reset' })
                }}
              >
                {ui.repeatCheck}
              </button>
            )}
          </>
        )
      )}
      <MicAction pitch={pitch} />
    </Sheet>
  )
}

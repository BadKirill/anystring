import { useLayoutEffect, useRef } from 'react'
import type { InputAdvice } from '../audio/inputAdvice'
import { formatPitch } from '../core/music'
import type { Tuning } from '../core/tunings'
import type { GuidedStep } from '../core/tunings/guided'
import type { TunerState } from '../state/appState'
import type { UiCopy } from './strings'
import { useUi } from './useUi'

export function GuideButton({ guide }: { guide: TunerState['guide'] }) {
  const ui = useUi()
  const finish = guide.current?.phase === 'complete' ? ui.done : ui.cancelGuide
  return (
    <button
      type="button"
      className={guide.current ? 'chip chip-selected' : 'chip'}
      onClick={guide.current ? guide.cancel : guide.start}
    >
      {guide.current ? finish : ui.guided}
    </button>
  )
}

function instruction(step: GuidedStep, ui: UiCopy, advice?: InputAdvice): string {
  if (step.cue === 'mute') return ui.guideMute
  if (step.cue === 'hold') return ui.guideHold
  if (!step.reading) return advice ? ui[advice] : ui.playSelectedString
  const action = step.reading.direction === 'tighten' ? ui.tighten : ui.loosen
  return step.cue === 'retune' ? `${ui.guideRetune} · ${action}` : action
}

export function GuidedHint({
  step,
  tuning,
  advice,
}: {
  step: GuidedStep
  tuning: Tuning
  advice?: InputAdvice
}) {
  const ui = useUi()
  const status = useRef<HTMLParagraphElement>(null)
  // A first-run notice can push the target off small screens. Bring it
  // into view once on entry and leave subsequent scrolling to the player.
  useLayoutEffect(() => {
    const node = status.current
    if (node && node.offsetHeight > 0) node.scrollIntoView({ block: 'nearest' })
  }, [])
  if (step.phase === 'complete') {
    return (
      <p className="hint guided-hint hint-in-tune" role="status">
        {ui.guideDone}
      </p>
    )
  }
  const phase = step.phase === 'tune' ? ui.guideTune : ui.guideVerify
  const target = tuning.strings[step.index]
  return (
    <p ref={status} className="hint guided-hint" role="status">
      <strong>
        {phase} · {step.index + 1}/{tuning.strings.length} ·{' '}
        {target && formatPitch(target.pitch)}
      </strong>
      <span>{instruction(step, ui, advice)}</span>
    </p>
  )
}

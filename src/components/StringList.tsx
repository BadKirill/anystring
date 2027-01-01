import { useLayoutEffect } from 'react'

import { playReferencePitch, warmReferenceAudio } from '../audio/referenceTone'
import { formatPitch, pitchToMidi, type Pitch } from '../core/music'
import type { Instrument, Tuning } from '../core/tunings'
import { useUi } from './useUi'
import { useStringRailScroll } from './useStringRailScroll'

function stringThickness(pitch: Pitch): number {
  const midi = pitchToMidi(pitch)
  const E4_MIDI = 64
  return Math.min(6.5, Math.max(1, (E4_MIDI - midi) * 0.14 + 1))
}

function StringGauge({ pitch, active }: { pitch: Pitch; active: boolean }) {
  const thickness = stringThickness(pitch)
  return (
    <svg className="string-gauge" viewBox="0 0 12 72" aria-hidden="true">
      <circle cx="6" cy="4" r="1.8" fill="currentColor" opacity={active ? 0.9 : 0.5} />
      <line
        x1="6"
        y1="4"
        x2="6"
        y2="68"
        stroke="currentColor"
        strokeWidth={thickness}
        strokeLinecap="round"
        opacity={active ? 1 : 0.75}
      />
      <circle cx="6" cy="68" r="1.8" fill="currentColor" opacity={active ? 0.9 : 0.5} />
    </svg>
  )
}

interface StringListProps {
  tuning: Tuning
  activeIndex: number | null
  manualIndex: number | null
  checked: readonly number[]
  onSelect: (index: number | null) => void
  onEdit: (index: number) => void
}

function stringControlName(
  index: number,
  pitch: Pitch,
  checked: boolean,
  inTune: string,
): string {
  const label = `${String(index + 1)} ${formatPitch(pitch)}`
  if (!checked) {
    return label
  }
  return `${label}, ${inTune}`
}

function StringCheck() {
  return (
    <svg className="string-check" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M3.5 8.5 6.5 11.5 12.5 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function tapString(
  index: number,
  pitch: Pitch,
  instrument: Instrument,
  manualIndex: number | null,
  onSelect: (index: number | null) => void,
  onEdit: (index: number) => void,
): void {
  void warmReferenceAudio().then(() => playReferencePitch(pitch, instrument))
  if (manualIndex === index) {
    onEdit(index)
  } else {
    onSelect(index)
  }
}

function revealActiveString(
  root: HTMLDivElement | null,
  activeIndex: number | null,
): void {
  if (root === null || activeIndex === null) {
    return
  }
  const item = root.children.item(activeIndex)
  if (!item) {
    return
  }
  // scrollIntoView would also move the page while the user reads the notice.
  const rail = root.getBoundingClientRect()
  const bounds = item.getBoundingClientRect()
  if (bounds.left < rail.left) {
    root.scrollLeft += bounds.left - rail.left
  } else if (bounds.right > rail.right) {
    root.scrollLeft += bounds.right - rail.right
  }
}

function StringItem({
  index,
  pitch,
  active,
  manual,
  checked,
  inTune,
  onTap,
}: {
  index: number
  pitch: Pitch
  active: boolean
  manual: boolean
  checked: boolean
  inTune: string
  onTap: () => void
}) {
  const classes = [
    'string-button',
    active ? 'string-active' : '',
    manual ? 'string-manual' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div className="string-item">
      <StringGauge pitch={pitch} active={active} />
      <button
        type="button"
        className={classes}
        aria-label={stringControlName(index, pitch, checked, inTune)}
        onClick={onTap}
      >
        <span className="string-number">{index + 1}</span>
        <span className="string-note">{formatPitch(pitch)}</span>
        {checked ? <StringCheck /> : null}
      </button>
    </div>
  )
}

export function StringList({
  tuning,
  activeIndex,
  manualIndex,
  checked,
  onSelect,
  onEdit,
}: StringListProps) {
  const ui = useUi()
  const rail = useStringRailScroll(tuning.strings.length)
  const { hasOverflow } = rail.overflow
  useLayoutEffect(() => {
    // A bounds read after a target change forces layout on the audio path.
    if (hasOverflow) revealActiveString(rail.ref.current, activeIndex)
  }, [activeIndex, rail.ref, hasOverflow])

  const listClass = rail.overflow.hasOverflow
    ? 'string-list string-list-overflow'
    : 'string-list'

  return (
    <div className="string-rail">
      <div ref={rail.ref} className={listClass} onScroll={rail.onScroll}>
        {tuning.strings.map((string, index) => (
          <StringItem
            key={index}
            index={index}
            pitch={string.pitch}
            active={index === activeIndex}
            manual={index === manualIndex}
            checked={checked.includes(index)}
            inTune={ui.inTune}
            onTap={() => {
              tapString(
                index,
                string.pitch,
                tuning.instrument,
                manualIndex,
                onSelect,
                onEdit,
              )
            }}
          />
        ))}
      </div>
    </div>
  )
}

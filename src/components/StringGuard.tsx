import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AnalyticsEvent } from '../core/analytics'
import type { Instrument } from '../core/tunings'
import type { StringWarning } from '../core/tunings/stringWarning'
import { TunerGauge } from './TunerGauge'
import { useUi } from './useUi'

interface Props {
  target: string
  reason: StringWarning['reason']
  instrument: Instrument
  track: (event: AnalyticsEvent) => void
  children: ReactNode
}

// The parent keys each instance by the selected string and suspected mismatch.
export function StringGuard({ target, reason, instrument, track, children }: Props) {
  const ui = useUi()
  const [confirmed, confirm] = useState(false)
  const reported = useRef(false)
  useEffect(() => {
    if (reported.current) return
    reported.current = true
    track({ type: 'tuner.guard', reason, action: 'shown', instrument })
  }, [track, reason, instrument])
  if (confirmed) return children
  return (
    <>
      <TunerGauge targetLabel={target} cents={null} inTune={false} />
      <div className="string-warning">
        <span role="status">{reason === 'octave' ? ui.checkOctave : ui.otherString}</span>
        <button
          type="button"
          className="chip"
          onClick={() => {
            confirm(true)
            track({ type: 'tuner.guard', reason, action: 'continue', instrument })
          }}
        >
          {ui.keepTarget}
        </button>
      </div>
    </>
  )
}

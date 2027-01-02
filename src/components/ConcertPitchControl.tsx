import { useState } from 'react'

import { MAX_CONCERT_PITCH, MIN_CONCERT_PITCH } from '../core/preferences'
import { readPreferences, writePreferences } from '../storage/preferencesStore'
import { usePreferences } from '../state/usePreferences'
import { useUi } from './useUi'

const SHORTCUTS = [432, 440, 442, 443]
const CHOICES = Array.from(
  { length: MAX_CONCERT_PITCH - MIN_CONCERT_PITCH + 1 },
  (_, index) => MIN_CONCERT_PITCH + index,
)

export function ConcertPitchControl() {
  const ui = useUi()
  const { concertPitchHz } = usePreferences()
  const [failed, setFailed] = useState(false)
  const save = (value: number) => {
    if (value !== concertPitchHz)
      writePreferences({ ...readPreferences(), concertPitchHz: value })
    setFailed(readPreferences().concertPitchHz !== value)
  }
  return (
    <div className="setting-choice">
      <label className="concert-pitch">
        {ui.concertPitch}
        <select
          value={concertPitchHz}
          onChange={(e) => {
            save(Number(e.currentTarget.value))
          }}
        >
          {CHOICES.map((hz) => (
            <option key={hz} value={hz}>
              {hz} {ui.hertz}
            </option>
          ))}
        </select>
      </label>
      <div className="setting-options concert-shortcuts">
        {SHORTCUTS.map((hz) => (
          <button
            type="button"
            key={hz}
            className={hz === concertPitchHz ? 'chip chip-selected' : 'chip'}
            aria-label={`${String(hz)} ${ui.hertz}`}
            aria-pressed={hz === concertPitchHz}
            onClick={() => {
              save(hz)
            }}
          >
            {hz}
          </button>
        ))}
      </div>
      {failed && <p role="alert">{ui.concertPitchNotSaved}</p>}
    </div>
  )
}

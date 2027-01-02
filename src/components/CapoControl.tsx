import type { Capo } from '../core/tunings/capo'
import { useUi } from './useUi'

export function CapoControl({ capo }: { capo: Capo }) {
  const ui = useUi()
  if (!capo.limit) return null
  return (
    <div className="capo-row">
      <label>
        {ui.capo}
        <select
          value={capo.fret}
          onChange={(e) => {
            capo.change(Number(e.currentTarget.value))
          }}
        >
          {Array.from({ length: capo.limit + 1 }, (_, fret) => (
            <option value={fret} key={fret}>
              {fret || ui.noCapo}
            </option>
          ))}
        </select>
      </label>
      {capo.fret > 0 && <p className="about-text">{ui.openStrings}</p>}
    </div>
  )
}

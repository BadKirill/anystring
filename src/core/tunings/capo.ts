import { pitchToMidi, midiToPitch, MAX_OCTAVE } from '../music'

import type { Tuning } from './types'

export interface Capo {
  open: Tuning
  fret: number
  limit: number
  change: (fret: number) => void
}
const TOP = pitchToMidi({ note: 'B', octave: MAX_OCTAVE })
export function capoLimit(tuning: Tuning): number {
  if (!['guitar', 'ukulele'].includes(tuning.instrument) || !tuning.strings.length)
    return 0
  const highest = Math.max(...tuning.strings.map(({ pitch }) => pitchToMidi(pitch)))
  return Math.max(0, Math.min(12, TOP - highest))
}
export function withCapo(open: Tuning, fret: number): Tuning {
  if (!Number.isInteger(fret) || fret < 1 || fret > capoLimit(open)) return open
  return {
    ...open,
    strings: open.strings.map(({ pitch }) => ({
      pitch: midiToPitch(pitchToMidi(pitch) + fret),
    })),
  }
}

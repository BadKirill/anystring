import type { Instrument } from '../core/tunings'

interface Reference {
  instrument: Instrument
  midi: number
  name: string
  reference: number
}

export const calibration: readonly Reference[] = [
  { instrument: 'guitar', midi: 40, name: 'guitar-e2_vl4_rr1_1', reference: 82.45 },
  { instrument: 'bass', midi: 33, name: 'bass-a2_f_rr1', reference: 54.84 },
  { instrument: 'ukulele', midi: 69, name: 'ukulele-A4', reference: 439.74 },
  {
    instrument: 'violin',
    midi: 55,
    name: 'violin-LLVln_ArcoVib_G3_p',
    reference: 195.65,
  },
  { instrument: 'viola', midi: 53, name: 'viola-805549', reference: 175.25 },
  { instrument: 'cello', midi: 57, name: 'cello-A2_p_d', reference: 220.2 },
  {
    instrument: 'double-bass',
    midi: 28,
    name: 'double-bass-BKCtbss_SusNV_E0_v3_rr1',
    reference: 41.2,
  },
]

export const offsets = [1, 3, 5, 7, 8, 9, 10, 15, 25].flatMap((c) => [-c, c])

export function calibratedTone(hz: number, rate: number): Float32Array {
  return Float32Array.from({ length: 24576 }, (_, i) => {
    const phase = (2 * Math.PI * hz * i) / rate
    return (
      0.1 *
      (Math.sin(phase) + 0.4 * Math.sin(phase * 2 + 0.4) + 0.25 * Math.sin(phase * 3))
    )
  })
}

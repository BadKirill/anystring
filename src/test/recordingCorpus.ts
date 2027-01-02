import type { Tuning } from '../core/tunings'
import type { Condition } from './recordingConditions'

// Independent spectral references for each take, not the ideal frequency of the string.
export const clips = [
  ['bass-a2_f_rr1', 33, 54.84],
  ['bass-db2_f_rr1', 25, 34.57],
  ['bass-e2_ff_rr1', 28, 42.07],
  ['bass-e2_p_rr1', 28, 41.63],
  ['bass-eb3_f_rr1', 39, 77.78],
  ['bass-gb3_f_rr1', 42, 92.07],
  ['guitar-a2_vl3_rr1_1', 45, 109.75],
  ['guitar-e2_vl1_rr1_1', 40, 82.03],
  ['guitar-e2_vl4_rr1_1', 40, 82.45],
  ['guitar-eb3_vl3_rr1_1', 51, 155.47],
  ['guitar-eb4_vl3_rr1_1', 63, 310.95],
  ['guitar-gb3_vl3_rr1_1', 54, 185.32],
] as const

interface Benchmark extends Condition {
  minCorrect: number
}

// Regression floors use all 180 windows, including attack, missed notes and decay.
export const cases: Benchmark[] = [
  { db: -24, minCorrect: 150 },
  { db: -42, minCorrect: 150 },
  { db: -50, minCorrect: 145 },
  { db: -56, minCorrect: 130 },
  { db: -60, minCorrect: 100 },
  { db: -24, snr: 20, minCorrect: 145 },
  { db: -24, snr: 12, minCorrect: 120 },
  { db: -50, snr: 20, minCorrect: 145 },
  { db: -24, emphasizeEven: true, minCorrect: 145 },
  { db: -50, emphasizeEven: true, snr: 12, minCorrect: 115 },
]

export type Instrument = Exclude<Tuning['instrument'], 'guitar' | 'bass'>
export type Take = readonly [source: string, midi: number, measuredHz: number]

export const profiles = {
  original: null,
  quiet: { db: -50 },
  noisy: { db: -24, snr: 12 },
  overtones: { db: -24, emphasizeEven: true },
  combined: { db: -50, snr: 12, emphasizeEven: true },
} satisfies Record<string, Condition | null>

interface Suite {
  instrument: Instrument
  takes: Take[]
  minimum: Record<keyof typeof profiles, number>
}

// MIDI is sounding pitch. Source labels use several different octave conventions.
export const suites: Suite[] = [
  {
    instrument: 'ukulele',
    takes: [
      ['G4', 67, 392.76],
      ['C4', 60, 261.72],
      ['E4', 64, 328.52],
      ['A4', 69, 439.74],
    ],
    minimum: { original: 50, quiet: 40, noisy: 27, overtones: 47, combined: 25 },
  },
  {
    instrument: 'violin',
    takes: [
      ['LLVln_ArcoVib_G3_p', 55, 195.65],
      ['LLVln_ArcoVib_A4_f', 69, 443.47],
      ['LLVln_ArcoVib_E5_p', 76, 664.39],
      ['LLVln_ArcoVib_C6_f', 84, 1034.62],
      ['LLVln_Pizz_A4_f_RR1', 69, 439.18],
      ['LLVln_Pizz_G3_f_RR1', 55, 194.34],
    ],
    minimum: { original: 70, quiet: 63, noisy: 49, overtones: 72, combined: 51 },
  },
  {
    instrument: 'viola',
    takes: [
      ['805549', 53, 175.25],
      ['805550', 65, 342.32],
      ['805553', 55, 194.56],
      ['805554', 67, 381.26],
    ],
    minimum: { original: 45, quiet: 45, noisy: 42, overtones: 44, combined: 39 },
  },
  {
    instrument: 'cello',
    takes: [
      ['C1_p_g', 36, 65.52],
      ['C1_f_d', 36, 65.66],
      ['A1_mf_g', 45, 109.84],
      ['A2_p_d', 57, 220.2],
      ['C1_1', 36, 65.18],
      ['A2_1', 57, 219.86],
    ],
    minimum: { original: 76, quiet: 69, noisy: 64, overtones: 70, combined: 65 },
  },
  {
    instrument: 'double-bass',
    takes: [
      ['BKCtbss_SusNV_E0_v1_rr1', 28, 41.23],
      ['BKCtbss_SusNV_E0_v3_rr1', 28, 41.2],
      ['BKCtbss_SusNV_G0_v1_rr1', 31, 48.99],
      ['BKCtbss_SusNV_D1_v3_rr1', 38, 73.38],
      ['BKCtbss_Pizz_E0_v3_rr1', 28, 40.9],
      ['BKCtbss_Pizz_D1_v1_rr1', 38, 73.72],
    ],
    minimum: { original: 70, quiet: 70, noisy: 69, overtones: 67, combined: 70 },
  },
]

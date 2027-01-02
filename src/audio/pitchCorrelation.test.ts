import { describe, expect, it } from 'vitest'

import { partialPower, refineShortPeriod, similarity } from './pitchCorrelation'

describe('period refinement', () => {
  it('compares opposite and matching cycles on the overlapping samples only', () => {
    const cycles = new Float32Array([1, 0, -1, 0, 1, 0, -1, 0])
    expect(similarity(cycles, 2)).toBe(-1)
    expect(similarity(cycles, 4)).toBe(1)
    expect(similarity(cycles, cycles.length)).toBe(0)
    expect(similarity(new Float32Array(128), 2)).toBe(0)
  })

  it('EC-correlation-bounds respects an offset view and drops only incomplete cycles', () => {
    const view = new Float32Array([900, 1, 2, 3, 4, 100, 900]).subarray(1, 6)
    // The last sample contributes to lag two, but lies outside the whole
    // cycle used for the second harmonic. Neighbours outside the view never count.
    expect(similarity(view, 2)).toBe(622 / 10039)
    expect(partialPower(view, 4, 2)).toBe(1 / 15)
  })

  it('keeps the candidate period when a transient has no repeating peak', () => {
    const impulse = new Float32Array(8192)
    impulse[4000] = 1
    expect(refineShortPeriod(impulse, 7.25)).toBe(7.25)
  })

  it('resolves a double period between sampled peaks to better than one cent', () => {
    const period = 5.58
    const pcm = Float32Array.from({ length: 8192 }, (_, i) =>
      Math.sin((2 * Math.PI * i) / period),
    )
    const refined = refineShortPeriod(pcm, period * 2)
    expect(Math.abs(1200 * Math.log2(refined / period))).toBeLessThan(1)
  })
})

describe('harmonic evidence', () => {
  it('measures a weak partial without leakage from a loud non-integer number of cycles', () => {
    const period = 48000 / 41.2
    const pure = Float32Array.from({ length: 8192 }, (_, i) =>
      Math.sin((2 * Math.PI * i) / period),
    )
    const mixed = pure.map((v, i) => v + 0.05 * Math.sin((4 * Math.PI * i) / period))
    expect(partialPower(pure, period, 2)).toBeLessThan(0.00001)
    expect(partialPower(mixed, period, 2)).toBeCloseTo(0.0025, 4)
    expect(partialPower(new Float32Array(8192), period, 1)).toBe(0)
  })
})

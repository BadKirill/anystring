import { describe, expect, it } from 'vitest'

import { refineShortPeriod, similarity } from './pitchCorrelation'

describe('period refinement', () => {
  it('compares opposite and matching cycles on the overlapping samples only', () => {
    const cycles = new Float32Array([1, 0, -1, 0, 1, 0, -1, 0])
    expect(similarity(cycles, 2)).toBe(-1)
    expect(similarity(cycles, 4)).toBe(1)
    expect(similarity(cycles, cycles.length)).toBe(0)
    expect(similarity(new Float32Array(128), 2)).toBe(0)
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

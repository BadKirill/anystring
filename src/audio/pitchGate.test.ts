import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { isPitchDetectionSuppressed, suppressPitchDetection } from './pitchGate'

describe('pitchGate', () => {
  let start = 0
  beforeEach(() => {
    vi.useFakeTimers()
    // performance.now resets with the mock clock, the module deadline persists.
    start += 1_000_000
    vi.advanceTimersByTime(start)
  })

  afterEach(() => {
    vi.advanceTimersByTime(60_000)
    vi.useRealTimers()
  })

  it('EC-tone-ungate rolls back a silent extension without erasing earlier audio', () => {
    suppressPitchDetection(300)
    vi.advanceTimersByTime(25)
    const cancel = suppressPitchDetection(2_500)
    cancel()
    expect(isPitchDetectionSuppressed()).toBe(true)
    vi.advanceTimersByTime(275)
    expect(isPitchDetectionSuppressed()).toBe(false)
  })

  it('leaves a newer note alone even when it has the same deadline', () => {
    const stale = suppressPitchDetection(300)
    vi.advanceTimersByTime(25)
    suppressPitchDetection(275)
    stale()
    expect(isPitchDetectionSuppressed()).toBe(true)
    vi.advanceTimersByTime(275)
    expect(isPitchDetectionSuppressed()).toBe(false)
  })

  it('EC-suppress-window suppresses detection until the duration elapses and later calls can extend it', () => {
    expect(isPitchDetectionSuppressed()).toBe(false)
    suppressPitchDetection(200)
    expect(isPitchDetectionSuppressed()).toBe(true)
    vi.advanceTimersByTime(199)
    expect(isPitchDetectionSuppressed()).toBe(true)
    vi.advanceTimersByTime(1)
    expect(isPitchDetectionSuppressed()).toBe(false)

    suppressPitchDetection(50)
    vi.advanceTimersByTime(40)
    suppressPitchDetection(100)
    vi.advanceTimersByTime(90)
    expect(isPitchDetectionSuppressed()).toBe(true)
    vi.advanceTimersByTime(10)
    expect(isPitchDetectionSuppressed()).toBe(false)
  })
})

import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MAX_OCTAVE, pitchToFrequency, type Pitch } from '../core/music'
import { IN_TUNE_CENTS, PRESET_TUNINGS, type Tuning } from '../core/tunings'
import { pulseHaptic } from '../platform/hapticPulse'
import { DEFAULT_PREFERENCES } from '../core/preferences'
import { writePreferences } from '../storage/preferencesStore'
import { deleteCustomTuning } from '../storage/customTuningsStore'
import { memoryStorage } from '../test/memoryStorage'
import { useTunerState } from './appState'

const { usePitch } = vi.hoisted(() => ({
  usePitch: vi.fn(),
}))

vi.mock('../audio/usePitch', () => ({
  usePitch,
}))

vi.mock('../platform/hapticPulse', () => ({
  pulseHaptic: vi.fn(),
}))

function hear(frequency: number | null, readingId?: number): void {
  usePitch.mockReturnValue({
    readingId,
    status: 'listening',
    error: null,
    frequency,
    clarity: 0.95,
    start: vi.fn(),
    stop: vi.fn(),
  })
}

function detuned(pitch: Pitch, cents: number): number {
  return pitchToFrequency(pitch) * 2 ** (cents / 1200)
}

const E2: Pitch = { note: 'E', octave: 2 }
const A2: Pitch = { note: 'A', octave: 2 }

function expectStringReading(
  analysis: ReturnType<typeof useTunerState>['analysis'],
  direction: 'in-tune' | 'tighten' | 'loosen',
  stringIndex: number,
): void {
  expect(analysis?.kind).toBe('string')
  if (analysis?.kind !== 'string') {
    return
  }
  expect(analysis.stringIndex).toBe(stringIndex)
  expect(analysis.direction).toBe(direction)
  if (direction === 'in-tune') {
    expect(Math.abs(analysis.cents)).toBeLessThanOrEqual(IN_TUNE_CENTS)
    return
  }
  expect(Math.abs(analysis.cents)).toBeGreaterThan(IN_TUNE_CENTS)
}

describe('useTunerState', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('sessionStorage', memoryStorage())
    usePitch.mockReturnValue({
      status: 'idle',
      error: null,
      frequency: null,
      clarity: null,
      start: vi.fn(),
      stop: vi.fn(),
    })
    vi.mocked(pulseHaptic).mockClear()
  })

  it.each([400, 432, 440, 442, 443, 480])(
    'EC-concert-targets tunes physical A2 under A4=%i in auto, manual and chromatic',
    (concertPitchHz) => {
      writePreferences({ ...DEFAULT_PREFERENCES, concertPitchHz })
      hear(concertPitchHz / 4)
      const { result } = renderHook(useTunerState)
      expectStringReading(result.current.analysis, 'in-tune', 1)
      expect(result.current.pitch.frequency).toBe(concertPitchHz / 4)
      act(() => result.current.selectString(1))
      expectStringReading(result.current.analysis, 'in-tune', 1)
      expect(result.current.analysis?.cents).toBeCloseTo(0, 8)
      act(() => result.current.setScreen('chromatic'))
      expect(result.current.analysis).toMatchObject({
        kind: 'chromatic',
        pitch: A2,
        direction: 'in-tune',
      })
      expect(result.current.analysis?.cents).toBeCloseTo(0, 8)
    },
  )

  it('EC-concert-targets holds calibrated E2 for the guide and clears the run on recalibration', () => {
    writePreferences({ ...DEFAULT_PREFERENCES, concertPitchHz: 432 })
    hear(null, 0)
    const { result, rerender } = renderHook(useTunerState)
    act(() => result.current.guide.start())
    hear(pitchToFrequency(E2, 432), 1)
    rerender()
    expect(result.current.guide.current?.cue).toBe('hold')
    hear(pitchToFrequency(E2, 432), 2)
    rerender()
    expect(result.current.checkedStrings).toEqual([0])
    act(() => writePreferences({ ...DEFAULT_PREFERENCES, concertPitchHz: 440 }))
    expect(result.current.guide.current).toBeNull()
    expect(result.current.checkedStrings).toEqual([])
  })

  it('EC-concert-pass does not interpret a reference change as a falling string', () => {
    hear(110 * 2 ** (11 / 1200))
    const { result } = renderHook(useTunerState)
    expectStringReading(result.current.analysis, 'loosen', 1)
    act(() => writePreferences({ ...DEFAULT_PREFERENCES, concertPitchHz: 446 }))
    expectStringReading(result.current.analysis, 'tighten', 1)
    expect(result.current.pitchHit).toBe(false)
    expect(result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).not.toHaveBeenCalled()
  })

  it('EC-capo-save follows calibrated sounding pitches while keeping open strings intact', () => {
    writePreferences({ ...DEFAULT_PREFERENCES, concertPitchHz: 432 })
    hear(108 * 2 ** (2 / 12), 1)
    const { result } = renderHook(useTunerState)
    act(() => result.current.capo?.change(2))
    expectStringReading(result.current.analysis, 'in-tune', 1)
    expect(result.current.capo?.open.strings[1]?.pitch).toEqual(A2)
    expect(result.current.pitch.frequency).toBe(108 * 2 ** (2 / 12))
  })

  it.each(['delete', 'refresh'])(
    'EC-capo-fallback clears ukulele capo on guitar fallback after %s',
    (action) => {
      const ukulele = PRESET_TUNINGS.find((tuning) => tuning.id === 'ukulele-open-c')
      if (!ukulele) throw new Error('Missing Open C')
      const { result } = renderHook(() => useTunerState())
      act(() => result.current.selectTuning(ukulele))
      act(() => result.current.capo?.change(2))
      act(() => result.current.editString(0, { note: 'D', octave: 4 }))
      act(() => result.current.saveDraft('Uku'))
      expect(result.current.capo?.fret).toBe(2)
      const id = result.current.tuning.id
      act(() => {
        if (action === 'delete') result.current.deleteCustom(id)
        else {
          deleteCustomTuning(id)
          result.current.refreshMyTunings()
        }
      })
      expect(result.current.tuning.id).toBe('guitar-standard')
      expect(result.current.capo?.fret).toBe(0)
      expect(result.current.tuning.strings[0]?.pitch).toEqual(E2)
      act(() => result.current.selectTuning(ukulele))
      expect(result.current.capo?.fret).toBe(0)
    },
  )

  it('resets manual targeting only when deleting the active custom tuning', () => {
    const { result } = renderHook(() => useTunerState())
    const eight: Tuning = {
      ...result.current.tuning,
      strings: Array.from({ length: 8 }, () => ({ pitch: E2 })),
    }
    act(() => {
      result.current.selectTuning(eight)
    })
    act(() => {
      result.current.saveDraft('Eight')
    })
    act(() => {
      result.current.selectString(7)
    })
    act(() => {
      result.current.deleteCustom('other')
    })
    expect(result.current.manualStringIndex).toBe(7)
    act(() => {
      result.current.deleteCustom(result.current.tuning.id)
    })
    expect(result.current.manualStringIndex).toBeNull()
    expect(result.current.tuning.id).toBe('guitar-standard')
  })

  it('EC-guide-lock starts empty and ignores old checks, held green and downward passes', () => {
    hear(pitchToFrequency(E2), 1)
    const { result, rerender } = renderHook(() => useTunerState())
    expect(result.current.checkedStrings).toEqual([0])
    act(() => result.current.guide.start())
    expect(result.current.guide.current?.cue).toBe('play')
    expect(result.current.checkedStrings).toEqual([])
    const play = (cents: number, id: number) => {
      hear(detuned(E2, cents), id)
      rerender()
    }
    play(0, 2)
    rerender()
    expect(result.current.guide.current?.cue).toBe('hold')
    play(12, 3)
    expectStringReading(result.current.analysis, 'loosen', 0)
    play(-12, 4)
    expect(result.current.pitchHit).toBe(false)
    expect(result.current.checkedStrings).toEqual([])
    play(0, 5)
    play(0, 6)
    expect(result.current.checkedStrings).toEqual([0])
    expect(result.current.manualStringIndex).toBe(1)
    expect(result.current.analysis).toBeNull()
    act(() => result.current.guide.cancel())
    expect(result.current.manualStringIndex).toBeNull()
  })

  it('EC-guide-reset cancels on manual selection, mode, tuning, edits and capture loss', () => {
    const { result, rerender } = renderHook(() => useTunerState())
    act(() => result.current.guide.start())
    expect(result.current.guide.current).toBeNull()
    hear(null, 1)
    rerender()
    const start = () => {
      act(() => result.current.guide.start())
      expect(result.current.guide.current?.index).toBe(0)
    }
    start()
    act(() => result.current.selectString(2))
    expect(result.current.guide.current).toBeNull()
    expect(result.current.manualStringIndex).toBe(2)
    start()
    act(() => result.current.setScreen('chromatic'))
    expect(result.current.guide.current).toBeNull()
    act(() => result.current.setScreen('strings'))
    expect(result.current.guide.current).toBeNull()
    start()
    act(() => result.current.selectTuning({ ...result.current.tuning, id: 'different' }))
    expect(result.current.guide.current).toBeNull()
    start()
    act(() => result.current.editString(0, A2))
    expect(result.current.guide.current).toBeNull()
    start()
    usePitch.mockReturnValue({ ...result.current.pitch, status: 'idle' })
    rerender()
    expect(result.current.guide.current).toBeNull()
    hear(null, 2)
    rerender()
    expect(result.current.guide.current).toBeNull()
  })

  it('EC-guide-finish discards completed verification on an edit and resets on background', () => {
    hear(null, 1)
    const { result, rerender } = renderHook(() => useTunerState())
    act(() =>
      result.current.selectTuning({ ...result.current.tuning, strings: [{ pitch: E2 }] }),
    )
    act(() => result.current.guide.start())
    const hz = pitchToFrequency(E2)
    for (const [id, frequency] of [hz, hz, null, hz, hz].entries()) {
      hear(frequency, id + 2)
      rerender()
    }
    expect(result.current.guide.current?.phase).toBe('complete')
    act(() => result.current.editString(0, E2))
    expect(result.current.guide.current).toBeNull()
    act(() => result.current.guide.start())
    expect(result.current.checkedStrings).toEqual([])
    act(() => result.current.selectTuning(result.current.tuning))
    expect(result.current.guide.current).toBeNull()
    act(() => result.current.guide.start())
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    hidden.mockRestore()
    expect(result.current.guide.current).toBeNull()
    act(() => result.current.guide.start())
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(result.current.guide.current).toBeNull()
  })

  it('EC-unison-lock waits for a manual target and never marks both strings', () => {
    const openC = PRESET_TUNINGS.find((tuning) => tuning.id === 'ukulele-open-c')
    if (!openC) throw new Error('Missing Open C')
    const { result, rerender } = renderHook(() => useTunerState())
    act(() => {
      result.current.selectTuning(openC)
    })
    hear(pitchToFrequency({ note: 'G', octave: 4 }))
    rerender()
    expect(result.current.analysis).toMatchObject({ kind: 'unison', candidates: [0, 3] })
    expect(result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).not.toHaveBeenCalled()
    act(() => {
      result.current.selectString(3)
    })
    expect(result.current.checkedStrings).toEqual([3])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
    act(() => {
      result.current.selectString(null)
    })
    expect(result.current.checkedStrings).toEqual([3])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
    act(() => {
      result.current.selectString(0)
    })
    expect(result.current.checkedStrings).toEqual([3, 0])
  })

  it('starts on the strings screen with the default tuning', () => {
    const { result } = renderHook(() => useTunerState())
    expect(result.current.screen).toBe('strings')
    expect(result.current.tuning.id).toBe('guitar-standard')
    expect(result.current.analysis).toBeNull()
  })

  it('routes auto, manual, and chromatic analysis', () => {
    const e2 = pitchToFrequency({ note: 'E', octave: 2 })
    usePitch.mockReturnValue({
      status: 'listening',
      error: null,
      frequency: e2,
      clarity: 0.95,
      start: vi.fn(),
      stop: vi.fn(),
    })
    const { result } = renderHook(() => useTunerState())
    expect(result.current.analysis?.kind).toBe('string')
    expect(
      result.current.analysis && 'stringIndex' in result.current.analysis
        ? result.current.analysis.stringIndex
        : null,
    ).toBe(0)
    act(() => {
      result.current.selectString(1)
    })
    expect(result.current.manualStringIndex).toBe(1)
    expect(
      result.current.analysis && 'stringIndex' in result.current.analysis
        ? result.current.analysis.stringIndex
        : null,
    ).toBe(1)
    act(() => {
      result.current.setScreen('chromatic')
    })
    expect(result.current.screen).toBe('chromatic')
    expect(result.current.analysis?.kind).toBe('chromatic')
  })

  it('turns an edited string into a custom draft and keeps the name on a second edit', () => {
    const { result } = renderHook(() => useTunerState())
    act(() => {
      result.current.editString(0, { note: 'D', octave: 2 })
    })
    expect(result.current.tuning.id).toBe('custom-draft')
    expect(result.current.tuning.name).toBe('Custom')
    act(() => {
      result.current.editString(0, { note: 'D', octave: 2 })
    })
    expect(result.current.tuning.id).toBe('custom-draft')
    act(() => {
      result.current.editString(1, { note: 'G', octave: 2 })
    })
    expect(result.current.tuning.name).toBe('Custom')
    const drop = PRESET_TUNINGS.find((tuning) => tuning.id === 'guitar-drop-d')
    if (!drop) {
      throw new Error('guitar-drop-d preset is missing')
    }
    act(() => {
      result.current.selectTuning(drop)
    })
    expect(result.current.tuning.id).toBe('guitar-drop-d')
    expect(result.current.manualStringIndex).toBeNull()
  })

  it('checks the displayed in-tune string and clears that check when the pitch changes', async () => {
    const e2 = pitchToFrequency({ note: 'E', octave: 2 })
    usePitch.mockReturnValue({
      status: 'listening',
      error: null,
      frequency: e2,
      clarity: 0.95,
      start: vi.fn(),
      stop: vi.fn(),
    })
    const { result } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    act(() => {
      result.current.editString(0, { note: 'F', octave: 2 })
    })
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([])
    })
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
  })

  it('EC-lock-cents checks inside eight cents and keeps the check past eight', async () => {
    hear(detuned(E2, -9))
    const flat = renderHook(() => useTunerState())
    await act(async () => undefined)
    expectStringReading(flat.result.current.analysis, 'tighten', 0)
    expect(flat.result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).not.toHaveBeenCalled()
    flat.unmount()

    hear(detuned(E2, 9))
    const sharp = renderHook(() => useTunerState())
    await act(async () => undefined)
    expectStringReading(sharp.result.current.analysis, 'loosen', 0)
    expect(sharp.result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).not.toHaveBeenCalled()
    sharp.unmount()

    hear(detuned(E2, -7))
    const { result, rerender } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    expectStringReading(result.current.analysis, 'in-tune', 0)
    expect(pulseHaptic).toHaveBeenCalledTimes(1)

    hear(detuned(E2, 40))
    rerender()
    await act(async () => undefined)
    expectStringReading(result.current.analysis, 'loosen', 0)
    expect(result.current.checkedStrings).toEqual([0])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)

    hear(detuned(E2, 7))
    rerender()
    await waitFor(() => {
      expect(pulseHaptic).toHaveBeenCalledTimes(2)
    })
    expectStringReading(result.current.analysis, 'in-tune', 0)
    expect(result.current.checkedStrings).toEqual([0])
  })

  it('EC-auto-midpoint holds the target through jitter and releases on a clear change', () => {
    hear(detuned(E2, 220), 1)
    const { result, rerender } = renderHook(() => useTunerState())
    for (const [frame, offset] of [249, 251, 249, 254].entries()) {
      hear(detuned(E2, offset), frame + 2)
      rerender()
      expectStringReading(result.current.analysis, 'loosen', 0)
    }
    hear(detuned(E2, 300), 6)
    rerender()
    expectStringReading(result.current.analysis, 'tighten', 1)
    hear(null, 7)
    rerender()
    hear(detuned(E2, 249), 8)
    rerender()
    expectStringReading(result.current.analysis, 'loosen', 0)
    act(() => {
      result.current.setScreen('chromatic')
    })
    hear(detuned(E2, 251), 9)
    rerender()
    act(() => {
      result.current.setScreen('strings')
    })
    expectStringReading(result.current.analysis, 'tighten', 1)
  })

  it.each(['next', 'manual', 'repeat', 'same-string'])(
    'EC-pass-scope clears a pass on %s without another check or pulse',
    (mode) => {
      hear(detuned(E2, 15), 1)
      const { result, rerender } = renderHook(() => useTunerState(), {
        reactStrictMode: true,
      })
      hear(detuned(E2, -15), 2)
      rerender()
      expect(result.current.pitchHit).toBe(true)
      expect(result.current.checkedStrings).toEqual([0])
      if (mode === 'manual' || mode === 'same-string')
        act(() => {
          result.current.selectString(mode === 'manual' ? 1 : 0)
        })
      else {
        hear(mode === 'repeat' ? detuned(E2, -15) : detuned(A2, -35), 3)
        rerender()
      }
      expect(result.current.pitchHit).toBe(false)
      expect(result.current.checkedStrings).toEqual([0])
      expect(pulseHaptic).toHaveBeenCalledTimes(1)
    },
  )

  it('EC-pass-check marks a string that falls through the target and stays flat', async () => {
    hear(detuned(E2, 12))
    const { result, rerender } = renderHook(() => useTunerState())
    await act(async () => undefined)
    expectStringReading(result.current.analysis, 'loosen', 0)
    expect(result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).not.toHaveBeenCalled()

    hear(detuned(E2, -12))
    rerender()
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    expectStringReading(result.current.analysis, 'tighten', 0)
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
  })

  it('EC-lock-manual checks only the selected string', async () => {
    hear(pitchToFrequency(E2))
    const { result, rerender } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })

    act(() => {
      result.current.selectString(1)
    })
    await act(async () => undefined)
    expect(result.current.manualStringIndex).toBe(1)
    expectStringReading(result.current.analysis, 'tighten', 1)
    expect(result.current.checkedStrings).toEqual([0])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)

    hear(pitchToFrequency(A2))
    rerender()
    expectStringReading(result.current.analysis, 'in-tune', 1)
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0, 1])
    })
    expect(pulseHaptic).toHaveBeenCalledTimes(2)
  })

  it('EC-lock-preset clears checks when the preset changes even while the new string is in tune', async () => {
    hear(pitchToFrequency(A2))
    const { result } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([1])
    })
    const drop = PRESET_TUNINGS.find((tuning) => tuning.id === 'guitar-drop-d')
    if (!drop) {
      throw new Error('guitar-drop-d preset is missing')
    }
    act(() => {
      result.current.selectTuning(drop)
    })
    await act(async () => undefined)
    expect(result.current.tuning.id).toBe('guitar-drop-d')
    expectStringReading(result.current.analysis, 'in-tune', 1)
    expect(result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
  })

  it('EC-lock-same-note keeps the check when a string is saved at the same pitch', async () => {
    hear(pitchToFrequency(E2))
    const { result } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    act(() => {
      result.current.editString(0, E2)
    })
    await act(async () => undefined)
    expect(result.current.tuning.id).toBe('guitar-standard')
    expect(result.current.checkedStrings).toEqual([0])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
  })

  it('clears the check when an unheard string changes pitch', async () => {
    hear(pitchToFrequency(E2))
    const { result } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    act(() => {
      result.current.editString(5, { note: 'F', octave: 4 })
    })
    await act(async () => undefined)
    expect(result.current.tuning.id).toBe('custom-draft')
    expectStringReading(result.current.analysis, 'in-tune', 0)
    expect(result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
  })

  it('EC-lock-gated does not check a gated pitch and keeps the check when the pitch drops out', async () => {
    hear(null)
    const { result, rerender } = renderHook(() => useTunerState())
    await act(async () => undefined)
    expect(result.current.analysis).toBeNull()
    expect(result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).not.toHaveBeenCalled()

    hear(pitchToFrequency(E2))
    rerender()
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    expect(pulseHaptic).toHaveBeenCalledTimes(1)

    hear(null)
    rerender()
    await act(async () => undefined)
    expect(result.current.analysis).toBeNull()
    expect(result.current.checkedStrings).toEqual([0])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
  })

  it('keeps the check and stays quiet on the chromatic screen', async () => {
    hear(pitchToFrequency(E2))
    const { result } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    act(() => {
      result.current.setScreen('chromatic')
    })
    await act(async () => undefined)
    expect(result.current.analysis?.kind).toBe('chromatic')
    expect(result.current.checkedStrings).toEqual([0])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
  })

  it('keeps the direction for a detuned unison and checks only a manual target', async () => {
    const twins: Tuning = {
      id: 'twins',
      name: 'Twins',
      instrument: 'guitar',
      strings: [{ pitch: E2 }, { pitch: E2 }],
    }
    hear(pitchToFrequency(E2))
    const { result, rerender } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    act(() => {
      result.current.selectTuning(twins)
    })
    await act(async () => undefined)
    expect(result.current.checkedStrings).toEqual([])

    hear(detuned(E2, 40))
    rerender()
    await act(async () => undefined)
    expect(result.current.analysis).toMatchObject({
      kind: 'unison',
      direction: 'loosen',
      candidates: [0, 1],
    })
    act(() => {
      result.current.selectString(0)
    })
    expectStringReading(result.current.analysis, 'loosen', 0)
    expect(result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)

    hear(pitchToFrequency(E2))
    rerender()
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    expect(pulseHaptic).toHaveBeenCalledTimes(2)
  })

  it('EC-lock-save clears checks when a draft is saved under a new id', async () => {
    hear(pitchToFrequency(E2))
    const { result } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    act(() => {
      result.current.saveDraft('Mine')
    })
    await act(async () => undefined)
    expect(result.current.tuning.name).toBe('Mine')
    expect(result.current.tuning.id.startsWith('custom-')).toBe(true)
    expectStringReading(result.current.analysis, 'in-tune', 0)
    expect(result.current.checkedStrings).toEqual([])
    expect(pulseHaptic).toHaveBeenCalledTimes(1)
  })

  it('EC-lock-rename keeps the check when only the name changes', async () => {
    hear(pitchToFrequency(E2))
    const { result, rerender } = renderHook(() => useTunerState())
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    act(() => {
      result.current.saveDraft('Mine')
    })
    await act(async () => undefined)
    expect(result.current.checkedStrings).toEqual([])

    hear(detuned(E2, 40))
    rerender()
    await act(async () => undefined)
    hear(pitchToFrequency(E2))
    rerender()
    await waitFor(() => {
      expect(result.current.checkedStrings).toEqual([0])
    })
    const id = result.current.tuning.id
    const pulses = vi.mocked(pulseHaptic).mock.calls.length

    act(() => {
      result.current.renameCustom(id, 'Renamed')
    })
    await act(async () => undefined)
    expect(result.current.tuning.id).toBe(id)
    expect(result.current.tuning.name).toBe('Renamed')
    expect(result.current.checkedStrings).toEqual([0])
    expect(pulseHaptic).toHaveBeenCalledTimes(pulses)
  })
})

it('EC-capo-save edits and stores open pitches while sounding shifted notes, dropping invalid frets', () => {
  hear(null)
  const { result } = renderHook(useTunerState)
  act(() => result.current.capo?.change(2))
  act(() => result.current.capo?.change(13))
  expect(result.current.capo?.fret).toBe(2)
  act(() => result.current.editString(0, { note: 'D', octave: 2 }))
  expect(result.current.tuning.strings[0]?.pitch).toEqual(E2)
  act(() => result.current.saveDraft('Capo practice'))
  expect(
    result.current.pickerTunings.find((t) => t.name === 'Capo practice')?.strings[0]
      ?.pitch.note,
  ).toBe('D')
  act(() => result.current.editString(0, { note: 'B', octave: MAX_OCTAVE }))
  expect(result.current.capo?.fret).toBe(0)
  act(() => result.current.editString(0, E2))
  expect(result.current.tuning.strings[0]?.pitch).toEqual(E2)
})

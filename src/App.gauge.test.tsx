import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { pitchToFrequency } from './core/music'
import { memoryStorage } from './test/memoryStorage'
import { UI } from './components/strings'
import * as rail from './components/useStringRailScroll'
import App from './App'

const { pitch } = vi.hoisted(() => ({
  pitch: {
    status: 'listening' as const,
    error: null as null,
    frequency: 0 as number | null,
    clarity: 0.95 as number | null,
    start: vi.fn(),
    stop: vi.fn(),
  },
}))

vi.mock('./audio/usePitch', () => ({
  usePitch: () => pitch,
}))

vi.mock('./audio/referenceTone', () => ({
  playReferencePitch: vi.fn(() => Promise.resolve()),
  warmReferenceAudio: vi.fn(() => Promise.resolve()),
}))

describe('App pitch display', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('sessionStorage', memoryStorage())
    pitch.status = 'listening'
    pitch.frequency = pitchToFrequency({ note: 'E', octave: 2 })
    pitch.clarity = 0.95
  })

  it('EC-rail-pitch skips rail renders during needle motion but follows a new string', () => {
    const measure = vi.spyOn(rail, 'useStringRailScroll')
    try {
      pitch.frequency = 80
      const { container, rerender } = render(<App />)
      const needle = () =>
        container
          .querySelector('.gauge line[stroke-linecap="round"]')
          ?.getAttribute('style')
      const before = needle()
      measure.mockClear()
      pitch.frequency = 81
      rerender(<App />)
      expect(needle()).not.toBe(before)
      expect(measure).not.toHaveBeenCalled()
      pitch.frequency = 110
      rerender(<App />)
      expect(container.querySelector('.string-active')?.textContent).toContain('A2')
      expect(measure).toHaveBeenCalled()
    } finally {
      measure.mockRestore()
    }
  })

  it('EC-gauge-center centers the gauge on an in-tune string and shows chromatic cents', async () => {
    const user = userEvent.setup()
    const e2 = pitchToFrequency({ note: 'E', octave: 2 })
    pitch.frequency = e2 * 2 ** (4 / 1200)
    const { container } = render(<App />)
    expect(container.querySelector('.gauge-note')?.textContent).toBe('E2')
    expect(container.querySelector('line[stroke-linecap="round"]')?.outerHTML).toContain(
      'rotate(0deg)',
    )
    expect(container.querySelector('.gauge-note-in-tune')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: UI.screenChromatic }))
    expect(container.querySelector('.gauge-note')?.textContent).toBe('E2')
    pitch.frequency = 440
    await user.click(screen.getByRole('tab', { name: UI.screenStrings }))
    await user.click(screen.getByRole('tab', { name: UI.screenChromatic }))
    expect(container.querySelector('.gauge-note')?.textContent).toBe('A4')
  })

  it('marks the in-tune string and hides those buttons on the chromatic screen', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)
    const low = await screen.findByRole('button', { name: '1 E2, in tune' })
    expect(low.querySelectorAll('.string-check')).toHaveLength(1)
    expect(low.querySelector('.string-check')?.getAttribute('aria-hidden')).toBe('true')
    expect(
      screen.getByRole('button', { name: '2 A2' }).querySelector('.string-check'),
    ).toBeNull()
    expect(container.querySelectorAll('.string-check')).toHaveLength(1)
    await user.click(screen.getByRole('tab', { name: UI.screenChromatic }))
    expect(screen.queryByRole('button', { name: '1 E2, in tune' })).toBeNull()
    expect(container.querySelectorAll('.string-check')).toHaveLength(0)
  })
})

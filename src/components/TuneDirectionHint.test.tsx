import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { TuneDirectionHint } from './TuneDirectionHint'
import { UI, copyFor } from './strings'
import { readPreferences, writePreferences } from '../storage/preferencesStore'
import type { PitchState } from '../audio/pitchState'
import type { Tuning } from '../core/tunings'

const TUNING: Tuning = {
  id: 'guitar-standard',
  name: 'Standard E',
  instrument: 'guitar',
  strings: [{ pitch: { note: 'E', octave: 2 } }, { pitch: { note: 'A', octave: 2 } }],
}

const idle: PitchState = {
  status: 'idle',
  error: null,
  frequency: null,
  clarity: null,
}

describe('TuneDirectionHint', () => {
  it.each(['en', 'ru'] as const)(
    'EC-capture-hints gives actionable %s hints for busy, stalled and clipped input',
    (locale) => {
      writePreferences({ ...readPreferences(), locale })
      const ui = copyFor(locale)
      const renderHint = (pitch: PitchState) => (
        <TuneDirectionHint
          pitch={pitch}
          analysis={null}
          tuning={TUNING}
          manualMode={false}
          chromatic={true}
        />
      )
      const error = { ...idle, status: 'error', error: 'unavailable' } as const
      const view = render(renderHint({ ...error, issue: 'busy' }))
      expect(screen.getByRole('alert').textContent).toBe(ui.micBusy)
      view.rerender(renderHint({ ...error, issue: 'stalled' }))
      expect(screen.getByRole('alert').textContent).toBe(ui.micStalled)
      view.rerender(renderHint({ ...idle, status: 'listening', issue: 'clipping' }))
      expect(screen.getByText(ui.micClipping)).toBeDefined()
    },
  )
  it('EC-capture-hints keeps the direction legible during a clipping warning', () => {
    render(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening', frequency: 80, issue: 'clipping' }}
        analysis={{ kind: 'string', stringIndex: 0, cents: -12, direction: 'tighten' }}
        tuning={TUNING}
        manualMode={false}
        chromatic={false}
      />,
    )
    expect(screen.getByText(/too low — tighten/)).toBeDefined()
    expect(screen.getByRole('status').textContent).toBe(UI.micClipping)
  })

  it('shows microphone errors from the pitch state', () => {
    render(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'error', error: 'permission-denied' }}
        analysis={null}
        tuning={TUNING}
        manualMode={false}
        chromatic={false}
      />,
    )
    expect(screen.getByRole('alert').textContent).toBe(UI.micDenied)
  })

  it('shows starting and listening idle copy', () => {
    const { rerender } = render(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'starting' }}
        analysis={null}
        tuning={TUNING}
        manualMode={false}
        chromatic={false}
      />,
    )
    expect(screen.getByText(UI.starting)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening' }}
        analysis={null}
        tuning={TUNING}
        manualMode={false}
        chromatic={false}
      />,
    )
    expect(screen.getByText(UI.playAnyString)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening' }}
        analysis={null}
        tuning={TUNING}
        manualMode
        chromatic={false}
      />,
    )
    expect(screen.getByText(UI.playSelectedString)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening' }}
        analysis={null}
        tuning={TUNING}
        manualMode={false}
        chromatic
      />,
    )
    expect(screen.getByText(UI.playANote)).toBeTruthy()
  })

  it('EC-hint-round describes string and chromatic analysis', () => {
    const { rerender } = render(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening', frequency: 82 }}
        analysis={{ kind: 'string', stringIndex: 0, cents: 0, direction: 'in-tune' }}
        tuning={TUNING}
        manualMode={false}
        chromatic={false}
      />,
    )
    expect(screen.getByText(/String 1 \(E2\): in tune/)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening', frequency: 80 }}
        analysis={{ kind: 'string', stringIndex: 0, cents: -12, direction: 'tighten' }}
        tuning={TUNING}
        manualMode={false}
        chromatic={false}
      />,
    )
    expect(screen.getByText(/too low — tighten/)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening', frequency: 84 }}
        analysis={{ kind: 'string', stringIndex: 0, cents: 12, direction: 'loosen' }}
        tuning={TUNING}
        manualMode={false}
        chromatic={false}
      />,
    )
    expect(screen.getByText(/too high — loosen/)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening', frequency: 440 }}
        analysis={{
          kind: 'chromatic',
          pitch: { note: 'A', octave: 4 },
          cents: 0,
          direction: 'in-tune',
        }}
        tuning={TUNING}
        manualMode={false}
        chromatic
      />,
    )
    expect(screen.getByText(`A4 · ${UI.chromaticCentered}`)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening', frequency: 430 }}
        analysis={{
          kind: 'chromatic',
          pitch: { note: 'A', octave: 4 },
          cents: -18,
          direction: 'tighten',
        }}
        tuning={TUNING}
        manualMode={false}
        chromatic
      />,
    )
    expect(screen.getByText(/-18¢/)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening', frequency: 450 }}
        analysis={{
          kind: 'chromatic',
          pitch: { note: 'A', octave: 4 },
          cents: 18,
          direction: 'loosen',
        }}
        tuning={TUNING}
        manualMode={false}
        chromatic
      />,
    )
    expect(screen.getByText(/\+18¢/)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening', frequency: 442 }}
        analysis={{
          kind: 'chromatic',
          pitch: { note: 'A', octave: 4 },
          cents: 5.4,
          direction: 'loosen',
        }}
        tuning={TUNING}
        manualMode={false}
        chromatic
      />,
    )
    expect(screen.getByText(/\+5¢/)).toBeTruthy()
    expect(screen.getByText(/sharp — tune down/)).toBeTruthy()
  })

  it('falls back to edit hint, empty chromatic, and missing-string copy', () => {
    const { rerender, container } = render(
      <TuneDirectionHint
        pitch={idle}
        analysis={null}
        tuning={TUNING}
        manualMode={false}
        chromatic={false}
      />,
    )
    expect(screen.getByText(UI.tapAgainToEdit)).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={idle}
        analysis={null}
        tuning={TUNING}
        manualMode={false}
        chromatic
      />,
    )
    expect(container.querySelector('[aria-hidden="true"]')).toBeTruthy()
    rerender(
      <TuneDirectionHint
        pitch={{ ...idle, status: 'listening', frequency: 82 }}
        analysis={{ kind: 'string', stringIndex: 9, cents: 0, direction: 'in-tune' }}
        tuning={TUNING}
        manualMode={false}
        chromatic={false}
      />,
    )
    expect(container.querySelector('.hint')?.textContent).toBe('')
  })
})

it.each([
  ['quiet', 'Too quiet. Move closer to the mic.'],
  ['noise', 'Try a quieter spot.'],
  ['unclear', 'Mute the other strings and play one note.'],
] as const)(
  'EC-input-advice shows %s help without overriding an error or tuning direction',
  (advice, text) => {
    const pitch: PitchState = { ...idle, status: 'listening', advice }
    const props = {
      pitch,
      analysis: null,
      tuning: TUNING,
      manualMode: true,
      chromatic: false,
    }
    const view = render(<TuneDirectionHint {...props} />)
    expect(screen.getByText(text)).toBeTruthy()
    view.rerender(
      <TuneDirectionHint
        {...props}
        pitch={{ ...pitch, status: 'error', error: 'permission-denied' }}
      />,
    )
    expect(screen.getByRole('alert').textContent).toBe(UI.micDenied)
    view.rerender(
      <TuneDirectionHint
        {...props}
        analysis={{ kind: 'string', stringIndex: 0, direction: 'in-tune', cents: 0 }}
      />,
    )
    expect(screen.getByText('String 1 (E2): in tune')).toBeTruthy()
  },
)

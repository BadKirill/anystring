import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { PRESET_TUNINGS } from '../core/tunings'
import type { PitchStatus } from '../audio/pitchState'
import { IntonationSheet } from './IntonationSheet'

function mount(concertPitchHz = 440) {
  const tuning = PRESET_TUNINGS[0]
  if (!tuning) throw new Error('no guitar')
  const start = vi.fn(),
    stop = vi.fn(),
    track = vi.fn(),
    onClose = vi.fn()
  let frame = 0
  const make = (
    frequency: number | null,
    status: PitchStatus = 'listening',
    readingId = ++frame,
  ) => (
    <IntonationSheet
      concertPitchHz={concertPitchHz}
      pitch={{
        frequency,
        readingId,
        clarity: 1,
        error: status === 'error' ? 'unavailable' : null,
        status,
        start,
        stop,
      }}
      tuning={tuning}
      track={track}
      onClose={onClose}
    />
  )
  const view = render(make(null))
  const push = (hz: number | null, count = 3) => {
    for (let i = 0; i < count; i++) view.rerender(make(hz))
  }
  return {
    push,
    track,
    start,
    stop,
    onClose,
    redraw: (status: PitchStatus) => view.rerender(make(null, status)),
    duplicate: () => view.rerender(make(110, 'listening', frame)),
  }
}
it('EC-intonation-sheet shows progress, repeats, per-string summaries and bounded metrics', async () => {
  const user = userEvent.setup()
  const app = mount()
  const tab = screen.getByRole('button', { name: '2 A2' })
  await user.click(tab)
  app.push(115)
  expect(screen.getByText(/Tune the open/)).toBeTruthy()
  app.push(110, 1)
  app.duplicate()
  app.duplicate()
  expect(screen.queryByText('Mute the string')).toBeNull()
  app.push(110, 2)
  expect(screen.getByText('Mute the string')).toBeTruthy()
  app.push(null)
  app.push(55)
  expect(screen.getByText(/Check the string/)).toBeTruthy()
  app.push(220)
  app.push(null)
  app.push(222)
  expect(within(screen.getByRole('status')).getByText(/\+15\.7 ¢/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Repeat check' }))
  app.push(110)
  app.push(null)
  app.push(220)
  app.push(null)
  app.push(222.1)
  expect(screen.getByText('Sharp at fret 12')).toBeTruthy()
  expect(app.track).toHaveBeenCalledWith({
    type: 'intonation.check',
    instrument: 'guitar',
    step: 'result',
    outcome: 'sharp',
  })
  const count = app.track.mock.calls.length
  app.push(222, 12)
  expect(app.track).toHaveBeenCalledTimes(count)
  expect(JSON.stringify(app.track.mock.calls)).not.toMatch(/222|15\.7|A2|Hz/)
  await user.click(screen.getByRole('button', { name: '1 E2' }))
  expect(screen.getByText('Open string')).toBeTruthy()
  expect(within(tab).getByText(/16\.4/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(app.onClose).toHaveBeenCalledOnce()
})
it('EC-intonation-stop drops partial work after Stop, allows retry and stays idle during startup', async () => {
  const app = mount()
  const user = userEvent.setup()
  app.push(82.4069)
  expect(screen.getByText('Mute the string')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Stop' }))
  expect(app.stop).toHaveBeenCalledOnce()
  app.redraw('starting')
  expect(screen.getByText(/Starting microphone/)).toBeTruthy()
  app.redraw('error')
  expect(screen.getByRole('alert')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Start tuning' }))
  expect(app.start).toHaveBeenCalledOnce()
  app.redraw('listening')
  expect(screen.getByText('Open string')).toBeTruthy()
})

it('EC-intonation-sheet measures the open string at the selected concert pitch', async () => {
  const app = mount(432)
  await userEvent.click(screen.getByRole('button', { name: '2 A2' }))
  app.push(108)
  expect(screen.getByText('Mute the string')).toBeTruthy()
})

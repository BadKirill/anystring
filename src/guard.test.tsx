import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { usePitch } from './audio/usePitch'
import { UI } from './components/strings'
import App from './App'
vi.mock('./audio/usePitch', () => ({ usePitch: vi.fn() }))
vi.mock('./audio/referenceTone', () => ({
  warmReferenceAudio: async () => undefined,
  playReferencePitch: async () => undefined,
}))

it('EC-guard-attack guards the first confirmed reading before visual damping and resets on silence', async () => {
  const user = userEvent.setup()
  const pitch = {
    status: 'listening' as const,
    error: null,
    clarity: 1,
    start: vi.fn(),
    stop: vi.fn(),
  }
  const read = (frequency: number | null) =>
    vi.mocked(usePitch).mockReturnValue({ ...pitch, frequency })
  read(null)
  const view = render(<App />)
  await user.click(screen.getByRole('button', { name: '1 E2' }))
  read(164.8138)
  view.rerender(<App />)
  expect(screen.getByText(UI.checkOctave)).toBeTruthy()
  expect(screen.queryByText(/loosen/)).toBeNull()
  await user.click(screen.getByRole('button', { name: UI.keepTarget }))
  expect(screen.getByText(/loosen/)).toBeTruthy()
  read(null)
  view.rerender(<App />)
  read(164.8138)
  view.rerender(<App />)
  expect(screen.getByText(UI.checkOctave)).toBeTruthy()
  read(82.4069)
  view.rerender(<App />)
  expect(screen.getByText(/E2.*in tune/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: UI.auto }))
  expect(screen.queryByText(UI.checkOctave)).toBeNull()
})

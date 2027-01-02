import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { StringGuard } from './StringGuard'
import { UI } from './strings'
it('EC-guard-override hides direction until confirmed and logs one warning per episode', async () => {
  const track = vi.fn()
  const view = () => (
    <StrictMode>
      <StringGuard target="B3" instrument="guitar" reason="other-string" track={track}>
        <span>direction</span>
      </StringGuard>
    </StrictMode>
  )
  const result = render(view())
  result.rerender(view())
  expect(screen.queryByText('direction')).toBeNull()
  expect(screen.getByRole('status').textContent).toContain(UI.otherString)
  expect(track.mock.calls).toEqual([
    [
      {
        type: 'tuner.guard',
        reason: 'other-string',
        action: 'shown',
        instrument: 'guitar',
      },
    ],
  ])
  await userEvent.click(screen.getByRole('button', { name: UI.keepTarget }))
  expect(screen.getByText('direction')).toBeTruthy()
  expect(track).toHaveBeenLastCalledWith({
    type: 'tuner.guard',
    reason: 'other-string',
    action: 'continue',
    instrument: 'guitar',
  })
})

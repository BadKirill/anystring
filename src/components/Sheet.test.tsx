import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Sheet } from './Sheet'
import { UI } from './strings'

describe('Sheet', () => {
  it('closes from the overlay and the footer, not from inside the panel', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { rerender } = render(
      <Sheet title="Settings" onClose={onClose}>
        <p>Body</p>
      </Sheet>,
    )
    expect(document.body.style.overflow).toBe('hidden')
    await user.click(screen.getByText('Body'))
    expect(onClose).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: UI.close }))
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.click(screen.getByText('Body').closest('.overlay') ?? document.body)
    expect(onClose).toHaveBeenCalledTimes(2)
    rerender(
      <Sheet title="Settings" onClose={onClose} tall>
        <p>Body</p>
      </Sheet>,
    )
    expect(document.querySelector('.sheet-tall')).toBeTruthy()
  })

  it('names the modal, handles cancel, and restores keyboard focus', () => {
    const onClose = vi.fn()
    const { rerender } = render(<button>Open</button>)
    const opener = screen.getByRole('button')
    opener.focus()
    rerender(
      <>
        <button>Open</button>
        <Sheet title="Tunings" onClose={onClose}>
          <p>Body</p>
        </Sheet>
      </>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Tunings' })
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Tunings' }))
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(onClose).toHaveBeenCalledTimes(1)
    rerender(<button>Open</button>)
    expect(document.activeElement).toBe(opener)
  })
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { playReferencePitch } from '../audio/referenceTone'
import { DEFAULT_PREFERENCES } from '../core/preferences'
import { writePreferences } from '../storage/preferencesStore'
import { NotePicker } from './NotePicker'
import { UI } from './strings'

vi.mock('../audio/referenceTone', () => ({
  playReferencePitch: vi.fn(() => Promise.reject(new Error('silent'))),
  warmReferenceAudio: vi.fn(() => Promise.resolve()),
}))

describe('NotePicker', () => {
  it('EC-octave-picker previews a picked note and confirms the selection', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    render(
      <NotePicker
        initial={{ note: 'E', octave: 2 }}
        instrument="bass"
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    )
    expect(screen.getByRole('button', { name: '0' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '6' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '7' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '9' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'A' }))
    await user.click(screen.getByRole('button', { name: '8' }))
    await user.click(screen.getByRole('button', { name: UI.done }))
    expect(playReferencePitch).toHaveBeenCalledWith({ note: 'A', octave: 8 }, 'bass')
    expect(onConfirm).toHaveBeenCalledWith({ note: 'A', octave: 8 })
  })

  it('EC-pref-note-off stays silent when note sound is off', async () => {
    vi.mocked(playReferencePitch).mockClear()
    writePreferences({ ...DEFAULT_PREFERENCES, noteSound: false })
    const user = userEvent.setup()
    render(
      <NotePicker
        initial={{ note: 'E', octave: 2 }}
        instrument="bass"
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'A' }))
    await user.click(screen.getByRole('button', { name: '3' }))
    expect(playReferencePitch).not.toHaveBeenCalled()
  })
})

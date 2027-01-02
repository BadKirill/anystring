import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { playReferencePitch } from '../audio/referenceTone'
import { PRESET_TUNINGS } from '../core/tunings'
import { StringList } from './StringList'

vi.mock('../audio/referenceTone', () => ({
  playReferencePitch: vi.fn(() => Promise.resolve()),
}))

describe('StringList', () => {
  it('selects a string on the first tap and edits on the second', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    const onEdit = vi.fn()
    const tuning = PRESET_TUNINGS[0]
    if (!tuning) {
      throw new Error('expected at least one preset tuning')
    }
    const { rerender } = render(
      <StringList
        tuning={tuning}
        activeIndex={0}
        manualIndex={null}
        checked={[]}
        onSelect={onSelect}
        onEdit={onEdit}
      />,
    )
    vi.mocked(playReferencePitch).mockRejectedValueOnce(new Error('unavailable'))
    fireEvent.click(screen.getByRole('button', { name: /E2/ }))
    expect(playReferencePitch).toHaveBeenCalledWith({ note: 'E', octave: 2 }, 'guitar')
    expect(onSelect).toHaveBeenCalledWith(0)
    rerender(
      <StringList
        tuning={tuning}
        activeIndex={0}
        manualIndex={0}
        checked={[]}
        onSelect={onSelect}
        onEdit={onEdit}
      />,
    )
    await user.click(screen.getByRole('button', { name: /E2/ }))
    expect(onEdit).toHaveBeenCalledWith(0)
  })

  it('marks the rail as overflowing when the row is wider than the view', () => {
    const tuning = PRESET_TUNINGS[0]
    if (!tuning) {
      throw new Error('expected at least one preset tuning')
    }
    const { container } = render(
      <StringList
        tuning={tuning}
        activeIndex={null}
        manualIndex={null}
        checked={[]}
        onSelect={vi.fn()}
        onEdit={vi.fn()}
      />,
    )
    const rail = container.querySelector('.string-list')
    expect(rail).toBeTruthy()
    if (!rail) {
      throw new Error('missing string list')
    }
    Object.defineProperty(rail, 'clientWidth', { configurable: true, value: 120 })
    Object.defineProperty(rail, 'scrollWidth', { configurable: true, value: 400 })
    fireEvent.scroll(rail)
    expect(rail.className).toContain('string-list-overflow')
  })

  it('names a checked string as in tune and keeps the active highlight', () => {
    const tuning = PRESET_TUNINGS[0]
    if (!tuning) {
      throw new Error('expected at least one preset tuning')
    }
    const { container } = render(
      <StringList
        tuning={tuning}
        activeIndex={0}
        manualIndex={0}
        checked={[0]}
        onSelect={vi.fn()}
        onEdit={vi.fn()}
      />,
    )
    const button = screen.getByRole('button', { name: '1 E2, in tune' })
    expect(button.getAttribute('aria-label')).toBe('1 E2, in tune')
    expect(button.className).toContain('string-active')
    expect(button.className).toContain('string-manual')
    expect(button.querySelector('.string-note')?.textContent).toBe('E2')
    expect(button.querySelectorAll('.string-check')).toHaveLength(1)
    expect(button.querySelector('.string-check')?.getAttribute('aria-hidden')).toBe(
      'true',
    )
    const second = screen.getByRole('button', { name: '2 A2' })
    expect(second.getAttribute('aria-label')).toBe('2 A2')
    expect(second.querySelector('.string-check')).toBeNull()
    expect(container.querySelectorAll('.string-check')).toHaveLength(1)
  })

  it('draws one check on every reached string and none on the others', () => {
    const tuning = PRESET_TUNINGS[0]
    if (!tuning) {
      throw new Error('expected at least one preset tuning')
    }
    const { container } = render(
      <StringList
        tuning={tuning}
        activeIndex={5}
        manualIndex={null}
        checked={[0, 5]}
        onSelect={vi.fn()}
        onEdit={vi.fn()}
      />,
    )
    const low = screen.getByRole('button', { name: '1 E2, in tune' })
    const high = screen.getByRole('button', { name: '6 E4, in tune' })
    expect(low.className).not.toContain('string-active')
    expect(high.className).toContain('string-active')
    expect(high.className).not.toContain('string-manual')
    expect(low.querySelector('.string-note')?.textContent).toBe('E2')
    expect(high.querySelector('.string-note')?.textContent).toBe('E4')
    expect(
      screen.getByRole('button', { name: '2 A2' }).querySelector('.string-check'),
    ).toBeNull()
    expect(container.querySelectorAll('.string-check')).toHaveLength(2)
  })

  it('leaves every string unnamed as in tune when none are checked', () => {
    const tuning = PRESET_TUNINGS[0]
    if (!tuning) {
      throw new Error('expected at least one preset tuning')
    }
    const { container } = render(
      <StringList
        tuning={tuning}
        activeIndex={null}
        manualIndex={null}
        checked={[]}
        onSelect={vi.fn()}
        onEdit={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: '1 E2' }).getAttribute('aria-label')).toBe(
      '1 E2',
    )
    expect(screen.queryByRole('button', { name: '1 E2, in tune' })).toBeNull()
    expect(container.querySelectorAll('.string-check')).toHaveLength(0)
  })
})

it('EC-rail-layout skips geometry for a fitting rail and reveals the same target when overflow begins', () => {
  const tuning = PRESET_TUNINGS[0]
  if (!tuning) throw new Error('missing tuning')
  const props = {
    tuning,
    manualIndex: null,
    checked: [],
    onSelect: vi.fn(),
    onEdit: vi.fn(),
  }
  const { container, rerender } = render(<StringList {...props} activeIndex={null} />)
  const rail = container.querySelector('.string-list')
  const last = rail?.children.item(tuning.strings.length - 1)
  if (!rail || !last) throw new Error('missing rail')
  const railBox = vi
    .spyOn(rail, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, 200, 80))
  const itemBox = vi
    .spyOn(last, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(312, 0, 52, 80))
  rerender(<StringList {...props} activeIndex={tuning.strings.length - 1} />)
  expect(railBox).not.toHaveBeenCalled()
  expect(itemBox).not.toHaveBeenCalled()
  Object.defineProperty(rail, 'clientWidth', { value: 200 })
  Object.defineProperty(rail, 'scrollWidth', { value: 380 })
  fireEvent.scroll(rail)
  expect(rail.scrollLeft).toBe(164)
  fireEvent.scroll(rail)
  expect(railBox).toHaveBeenCalledTimes(1)
  expect(itemBox).toHaveBeenCalledTimes(1)
})

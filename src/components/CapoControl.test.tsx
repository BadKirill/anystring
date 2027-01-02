import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { it, expect, vi } from 'vitest'
import { CapoControl } from './CapoControl'
import { PRESET_TUNINGS } from '../core/tunings'
it('EC-capo-control offers only reachable frets and labels the open-string editor', async () => {
  const open = PRESET_TUNINGS[0]
  if (!open) throw new Error('no preset')
  const change = vi.fn()
  const capo = { open, change, fret: 0, limit: 2 }
  const result = render(<CapoControl capo={capo} />)
  expect(screen.getAllByRole('option')).toHaveLength(3)
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Capo' }), '2')
  expect(change).toHaveBeenCalledExactlyOnceWith(2)
  result.rerender(<CapoControl capo={{ ...capo, fret: 2 }} />)
  expect(screen.getByText(/open strings/)).toBeTruthy()
  result.rerender(<CapoControl capo={{ ...capo, limit: 0 }} />)
  expect(screen.queryByRole('combobox')).toBeNull()
})

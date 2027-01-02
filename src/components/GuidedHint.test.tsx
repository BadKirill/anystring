import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { DEFAULT_PREFERENCES } from '../core/preferences'
import type { Tuning } from '../core/tunings'
import { startGuide, stepGuide } from '../core/tunings/guided'
import { writePreferences } from '../storage/preferencesStore'
import { memoryStorage } from '../test/memoryStorage'
import { GuidedHint } from './GuidedHint'

it('EC-guide-cue announces mute, correction and completed verification in Russian', () => {
  vi.stubGlobal('localStorage', memoryStorage())
  writePreferences({ ...DEFAULT_PREFERENCES, locale: 'ru' })
  const tuning: Tuning = {
    name: 'One string',
    id: 'one',
    instrument: 'guitar',
    strings: [{ pitch: { note: 'A', octave: 2 } }],
  }
  let step = startGuide()
  const { rerender } = render(<GuidedHint step={step} tuning={tuning} advice="quiet" />)
  expect(screen.getByRole('status').textContent).toContain(
    'Поднесите инструмент ближе к микрофону',
  )
  const hear = (frequency: number | null) => {
    step = stepGuide(step, tuning, { readingId: step.lastId + 1, frequency })
    rerender(<GuidedHint step={step} tuning={tuning} />)
    return screen.getByRole('status').textContent
  }
  expect(hear(110)).toContain('Удерживайте ноту')
  expect(hear(110)).toContain('Сначала заглушите предыдущую струну')
  expect(hear(null)).toContain('Проверка · 1/1 · A2')
  expect(hear(114)).toContain('Подстройте · высоко — ослабьте')
  expect(hear(106)).toContain('Подстройте · низко — подтяните')
  hear(110)
  expect(hear(110)).toBe('Все струны проверены')
})

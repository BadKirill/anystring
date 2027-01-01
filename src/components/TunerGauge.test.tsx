import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { TunerGauge } from './TunerGauge'

describe('TunerGauge', () => {
  it('shows an em dash and a muted needle when there is no reading', () => {
    const { container } = render(
      <TunerGauge cents={null} targetLabel={null} inTune={false} />,
    )
    expect(screen.getByText('—')).toBeTruthy()
    const needle = container.querySelector('line[stroke-linecap="round"]')
    expect(needle).not.toBeNull()
    expect(needle?.getAttribute('stroke')).toBe('var(--muted)')
    expect(needle?.outerHTML).toContain('rotate(0deg)')
  })

  it('EC-gauge-clamp rotates toward sharp, clamps at ±50 cents, and marks in-tune', () => {
    const { container, rerender } = render(
      <TunerGauge cents={25} targetLabel="E2" inTune={false} />,
    )
    expect(screen.getByText('E2')).toBeTruthy()
    expect(container.querySelector('line[stroke-linecap="round"]')?.outerHTML).toContain(
      'rotate(30deg)',
    )
    rerender(<TunerGauge cents={80} targetLabel="E2" inTune={false} />)
    expect(container.querySelector('line[stroke-linecap="round"]')?.outerHTML).toContain(
      'rotate(60deg)',
    )
    rerender(<TunerGauge cents={0} targetLabel="E2" inTune />)
    expect(container.querySelector('.gauge-note-in-tune')).toBeTruthy()
  })

  it('renders flat and sharp marks in chromatic mode', () => {
    render(<TunerGauge cents={12} targetLabel="A4" inTune={false} chromatic />)
    expect(screen.getByText('♭')).toBeTruthy()
    expect(screen.getByText('#')).toBeTruthy()
  })
})

function needleSeries(initial: number) {
  const { container, rerender } = render(
    <TunerGauge cents={initial} targetLabel="E2" inTune={false} />,
  )
  const line = () => {
    const node = container.querySelector<SVGLineElement>('line[stroke-linecap="round"]')
    if (!node) throw new Error('Missing needle')
    return node
  }
  const show = (
    cents: number | null,
    label = 'E2',
    chromatic = false,
    inTune = false,
  ) => {
    rerender(
      <TunerGauge
        cents={cents}
        targetLabel={label}
        chromatic={chromatic}
        inTune={inTune}
      />,
    )
    return line()
  }
  return { line, show }
}

it('EC-needle-jitter holds subpixel noise but follows accumulated small changes', () => {
  const { line, show } = needleSeries(12)
  const start = line().style.transform
  const changes = [12.1, 11.9, 12.2, 11.8, 12.1, 11.9, 12.1, 12.2].map(
    (cents) => show(cents).style.transform,
  )
  expect(changes.filter((angle) => angle !== start)).toHaveLength(0)
  expect(show(12.3).style.transform).not.toBe(start)
  expect(show(-12.3).style.transform).toContain('rotate(-')
  show(49.9)
  expect(show(50).style.transform).toBe('rotate(60deg)')
  expect(show(49.9).style.transform).not.toBe('rotate(60deg)')
  show(-49.9)
  expect(show(-50.05).style.transform).toBe('rotate(-60deg)')
})

it('EC-needle-center updates on sign, exact center and in-tune changes below a quarter cent', () => {
  const { show } = needleSeries(-0.1)
  expect(show(0.1).style.transform).toBe('rotate(0.12deg)')
  expect(show(0).style.transform).toBe('rotate(0deg)')
  expect(show(-0.1).style.transform).toBe('rotate(-0.12deg)')
  show(8.1, 'E2', true)
  const green = show(8, 'E2', true, true)
  expect(green.getAttribute('stroke')).toBe('var(--in-tune)')
  expect(green.style.transform).toBe('rotate(9.6deg)')
})

it('EC-needle-reset starts fresh on a new target, mode or loss of pitch', () => {
  const { line, show } = needleSeries(20)
  const initial = line()
  expect(show(25)).toBe(initial)
  const next = show(-25, 'A2')
  expect(next).not.toBe(initial)
  expect(next.style.transform).toBe('rotate(-30deg)')
  const chromatic = show(-25, 'A2', true)
  expect(chromatic).not.toBe(next)
  const muted = show(null, 'A2', true)
  expect(muted).not.toBe(chromatic)
  expect(muted.style.transform).toBe('rotate(0deg)')
  expect(show(null, 'D3', true)).toBe(muted)
  expect(show(20, 'A2', true)).not.toBe(muted)
  expect(show(0, 'A2', true, true).dataset.moving).toBe('true')
  expect(show(0, 'A2', false, true).dataset.moving).toBe('false')
  show(-8.5, 'A2')
  expect(show(0, 'E2', false, true).dataset.moving).toBe('false')
})

it('EC-needle-stack paints the moving needle over all static artwork in both modes', () => {
  const { show } = needleSeries(0)
  for (const chromatic of [false, true]) {
    const line = show(-32, 'E2', chromatic)
    const dial = line.ownerSVGElement
    expect(dial?.lastElementChild).toBe(line)
    expect(dial?.querySelector('circle')?.getAttribute('fill')).toBe(
      line.getAttribute('stroke'),
    )
    expect(show(0, 'E2', chromatic, true)).toBe(line)
    expect(dial?.querySelector('circle')?.getAttribute('fill')).toBe('var(--in-tune)')
  }
})

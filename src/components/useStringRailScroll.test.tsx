import { fireEvent, render } from '@testing-library/react'
import { Profiler } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { useStringRailScroll } from './useStringRailScroll'

function Rail({ count }: { count: number }) {
  const rail = useStringRailScroll(count)
  return (
    <div>
      <div
        ref={rail.ref}
        data-testid="scroller"
        data-overflow={String(rail.overflow.hasOverflow)}
        data-right={String(rail.overflow.canScrollRight)}
        onScroll={rail.onScroll}
      />
    </div>
  )
}

describe('useStringRailScroll', () => {
  it('EC-rail-scroll commits only changes to the visible scroll limits', () => {
    const commit = vi.fn()
    const { getByTestId } = render(
      <Profiler id="rail" onRender={commit}>
        <Rail count={8} />
      </Profiler>,
    )
    const el = getByTestId('scroller')
    Object.defineProperty(el, 'clientWidth', { value: 200 })
    Object.defineProperty(el, 'scrollWidth', { value: 400 })
    el.scrollLeft = 50
    fireEvent.scroll(el)
    expect(el.dataset.right).toBe('true')
    commit.mockClear()
    el.scrollLeft = 60
    fireEvent.scroll(el)
    el.scrollLeft = 75
    fireEvent.scroll(el)
    expect(commit).not.toHaveBeenCalled()
    el.scrollLeft = 200
    fireEvent.scroll(el)
    expect(el.dataset.right).toBe('false')
  })

  it('measures overflow after layout and scroll', () => {
    const { getByTestId, rerender } = render(<Rail count={8} />)
    const scroller = getByTestId('scroller')
    Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 200 })
    Object.defineProperty(scroller, 'scrollWidth', { configurable: true, value: 400 })
    Object.defineProperty(scroller, 'scrollLeft', { configurable: true, value: 0 })
    rerender(<Rail count={8} />)
    fireEvent.scroll(scroller)
    expect(scroller.dataset.overflow).toBe('true')
    expect(scroller.dataset.right).toBe('true')
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(scroller.style.overflowX).toBe('')
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(scroller.style.overflowX).toBe('')
  })
})

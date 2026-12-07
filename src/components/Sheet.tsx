import type { ReactNode } from 'react'

import { useUi } from './useUi'
import { useLockBodyScroll } from './useLockBodyScroll'

interface SheetProps {
  children: ReactNode
  onClose: () => void
  tall?: boolean
}

export function Sheet({ children, onClose, tall }: SheetProps) {
  const ui = useUi()
  useLockBodyScroll()

  return (
    <div className="overlay" onClick={onClose}>
      <div
        className={tall ? 'sheet sheet-tall' : 'sheet'}
        onClick={(event) => {
          event.stopPropagation()
        }}
      >
        <div className="sheet-scroll">{children}</div>
        <div className="sheet-footer">
          <button
            type="button"
            className="button-secondary button-full"
            onClick={onClose}
          >
            {ui.close}
          </button>
        </div>
      </div>
    </div>
  )
}

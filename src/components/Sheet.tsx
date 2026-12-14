import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

import { useUi } from './useUi'
import { useLockBodyScroll } from './useLockBodyScroll'

interface SheetProps {
  title: string
  children: ReactNode
  onClose: () => void
  tall?: boolean
}

function useModalDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) {
      return
    }
    const opener = document.activeElement
    if (typeof dialog.showModal === 'function') {
      dialog.showModal()
    } else {
      dialog.setAttribute('open', '')
    }
    dialog.querySelector('h2')?.focus()
    return () => {
      if (typeof dialog.close === 'function') {
        dialog.close()
      }
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus()
      }
    }
  }, [])
  return ref
}

export function Sheet({ title, children, onClose, tall }: SheetProps) {
  const ui = useUi()
  useLockBodyScroll()
  const ref = useModalDialog()
  const titleId = useId()

  return (
    <dialog
      ref={ref}
      className="overlay"
      aria-labelledby={titleId}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={onClose}
    >
      <div
        className={tall ? 'sheet sheet-tall' : 'sheet'}
        onClick={(event) => {
          event.stopPropagation()
        }}
      >
        <div className="sheet-scroll">
          <h2 id={titleId} tabIndex={-1}>
            {title}
          </h2>
          {children}
        </div>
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
    </dialog>
  )
}

import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    const previous = document.activeElement
    element.showModal()
    return () => {
      if (element.open) element.close()
      requestAnimationFrame(() => {
        if ((previous instanceof HTMLElement || previous instanceof SVGElement) && previous.isConnected
          && !previous.closest('[hidden]') && (document.activeElement === document.body || document.activeElement === previous)) {
          previous.focus({ preventScroll: true })
        }
      })
    }
  }, [])
  return <dialog ref={dialog} className="app-dialog" aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="dialog-header">
      <h2 id={id}>{title}</h2>
      <button type="button" className="icon-button" aria-label="Dialog schließen" onClick={onClose}>×</button>
    </header>
    <div className="dialog-body">{children}</div>
  </dialog>
}

import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useExit } from './presence'

export function Dialog({ title, onClose, children, closing: requestedClose = false, locked = false }: {
  title: string
  onClose: () => void
  children: ReactNode
  closing?: boolean
  locked?: boolean
}) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [isClosing, setClosing] = useState(false)
  const closing = requestedClose || isClosing
  useLayoutEffect(() => {
    const element = dialog.current!
    const previous = document.activeElement
    element.showModal()
    return () => {
      if (element.open) element.close()
      requestAnimationFrame(() => {
        if ((previous instanceof HTMLElement || previous instanceof SVGElement) && previous.isConnected
          && !previous.closest('[hidden], [inert]') && document.activeElement === document.body) {
          previous.focus({ preventScroll: true })
        }
      })
    }
  }, [])
  useExit(dialog, closing, () => {
    dialog.current?.close()
    onClose()
  })
  const requestClose = () => { if (!locked && !closing) setClosing(true) }
  return <dialog ref={dialog} className="app-dialog motion-panel" data-state={closing ? 'closing' : 'open'}
    aria-labelledby={id} onCancel={event => { event.preventDefault(); requestClose() }}
    onClickCapture={event => { if (closing) { event.preventDefault(); event.stopPropagation() } }}
    onClick={event => { if (event.target === event.currentTarget) requestClose() }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return
      const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, textarea, summary, [tabindex]',
      )].filter(element => element.tabIndex >= 0 && !element.matches(':disabled')
        && !element.closest('[inert], [hidden]') && element.getClientRects().length > 0)
      const edge = event.shiftKey ? focusable[0] : focusable.at(-1)
      if (edge && event.target === edge) {
        event.preventDefault()
        const next = event.shiftKey ? focusable.at(-1) : focusable[0]
        next?.focus()
      }
    }}>
    <header className="dialog-header">
      <h2 id={id}>{title}</h2>
      <button type="button" className="icon-button" aria-label="Dialog schließen" aria-disabled={locked || closing}
        onClick={requestClose}>×</button>
    </header>
    <div className="dialog-body">{children}</div>
  </dialog>
}

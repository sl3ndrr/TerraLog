import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

interface Props {
  map: ReactNode
  detail?: ReactNode
  preview?: ReactNode
  detailKey?: string
  onClose?: () => void
  hidden?: boolean
}
export function DetailLayout({ map, detail, preview, detailKey, onClose, hidden }: Props) {
  const panel = useRef<HTMLElement>(null)
  const [showPreview, setShowPreview] = useState(false)
  useLayoutEffect(() => {
    if (!detailKey || !panel.current) return
    panel.current.scrollTop = 0
    panel.current.querySelector<HTMLElement>('[data-detail-title]')?.focus({ preventScroll: true })
  }, [detailKey])

  return <section hidden={hidden} className={'stage' + (detail ? ' has-detail' : '') + (preview ? ' shared-mode' : '')
      + (showPreview ? ' is-preview' : '')}>
    {map}
    {preview && <div className="shared-controls">
      <div className="sheet-tabs" aria-label="Geteilte Ansicht">
        <button type="button" className="secondary" aria-pressed={!showPreview} onClick={() => setShowPreview(false)}>Details</button>
        <button type="button" className="secondary" aria-pressed={showPreview} onClick={() => setShowPreview(true)}>Vorschau</button>
      </div>
      <button type="button" className="icon-button" aria-label="Geteilte Ansicht schließen" onClick={onClose}>×</button>
    </div>}
    {detail && <aside className="detail-pane" aria-label="Ortsdetail" ref={panel}>
      {!preview && <div className="detail-toolbar"><button type="button" className="icon-button" aria-label="Detail schließen" onClick={onClose}>×</button></div>}
      {detail}
    </aside>}
    {preview && <aside className="preview-pane" aria-label="Externe Vorschau">{preview}</aside>}
  </section>
}

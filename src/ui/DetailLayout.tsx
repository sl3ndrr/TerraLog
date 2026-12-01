import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { usePresence } from './presence'

interface Props {
  map: ReactNode
  detail?: ReactNode
  preview?: ReactNode
  detailKey?: string
  placeName?: string
  onClose?: () => void
  onExited?: () => void
  hidden?: boolean
  editing?: boolean
  picking?: boolean
}
const sheetQuery = '(width < 900px)'

export function DetailLayout({ map, detail, preview, detailKey, placeName, onClose, onExited, hidden, editing, picking }: Props) {
  const panel = useRef<HTMLElement>(null)
  const id = useId()
  const presence = usePresence(detail ? { content: detail, key: detailKey, placeName } : undefined, panel, onExited)
  const [showPreview, setShowPreview] = useState(false)
  const [sheet, setSheet] = useState(() => matchMedia(sheetQuery).matches)
  const hasPreview = !!preview
  useLayoutEffect(() => {
    if (!hasPreview) return
    const media = matchMedia(sheetQuery)
    const update = () => setSheet(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [hasPreview])
  useLayoutEffect(() => {
    if (!detailKey || !panel.current) return
    panel.current.scrollTop = 0
    panel.current.querySelector<HTMLElement>('[data-detail-title]')?.focus({ preventScroll: true })
  }, [detailKey])

  return <section hidden={hidden} data-editing={editing || undefined} data-picking={picking || undefined}
    className={'stage' + (presence.value ? ' has-detail' : '') + (preview ? ' shared-mode' : '')
      + (showPreview ? ' is-preview' : '')}>
    {map}
    {presence.value && !preview && <div className="detail-scrim" aria-hidden="true"
      data-state={presence.closing ? 'closing' : 'open'} onClick={onClose} />}
    {preview && <div className="shared-controls">
      <div className="sheet-tabs" role="group" aria-label="Geteilte Ansicht">
        <button type="button" className="secondary" aria-pressed={!showPreview} aria-controls={id + '-detail'}
          onClick={() => setShowPreview(false)}>Details</button>
        <button type="button" className="secondary" aria-pressed={showPreview} aria-controls={id + '-preview'}
          onClick={() => setShowPreview(true)}>Vorschau</button>
      </div>
      <button type="button" className="icon-button" aria-label="Geteilte Ansicht schließen" onClick={onClose}>×</button>
    </div>}
    {presence.value && <aside id={id + '-detail'} className="detail-pane motion-panel" aria-label="Ortsdetail" ref={panel}
      inert={presence.closing || (hasPreview && sheet && showPreview)}
      data-state={presence.closing ? 'closing' : 'open'}>
      {!preview && <div className="detail-toolbar">
        <span className="compact-place-title">{presence.value.placeName}</span>
        <button type="button" className="icon-button" aria-label="Detail schließen" onClick={onClose}>×</button>
      </div>}
      <div className="detail-content" key={presence.value.key}>{presence.value.content}</div>
    </aside>}
    {preview && <aside id={id + '-preview'} className="preview-pane" inert={sheet && !showPreview}
      aria-label="Externe Vorschau">{preview}</aside>}
  </section>
}

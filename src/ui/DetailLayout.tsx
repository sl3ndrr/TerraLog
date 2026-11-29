import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

interface Props {
  map: ReactNode
  detail?: ReactNode
  detailKey?: string
  onClose?: () => void
}
export function DetailLayout({ map, detail, detailKey, onClose }: Props) {
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!detailKey || !panel.current) return
    panel.current.scrollTop = 0
    panel.current.querySelector<HTMLElement>('[data-detail-title]')?.focus({ preventScroll: true })
  }, [detailKey])

  return <section className={'stage' + (detail ? ' has-detail' : '')}>
    {map}
    {detail && <aside className="detail-pane" aria-label="Ortsdetail" ref={panel}>
      <div className="detail-toolbar"><button type="button" className="icon-button" aria-label="Detail schließen" onClick={onClose}>×</button></div>
      {detail}
    </aside>}
  </section>
}

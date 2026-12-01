import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Ref } from 'react'
import { validatedHttps } from '../domain/validation'

function knownBlocked(url: URL) {
  const hostname = url.hostname.replace(/\.$/, '')
  return hostname === 'photos.google.com' || hostname === 'photos.app.goo.gl'
    || (hostname === 'goo.gl' && (url.pathname === '/photos' || url.pathname.startsWith('/photos/')))
}

export function DirectLink({ link, label = 'Direkt in neuem Tab öffnen', ref }: {
  link: string; label?: string; ref?: Ref<HTMLAnchorElement>
}) {
  if (!validatedHttps(link)) return null
  return <a ref={ref} className="visit-link" href={link} target="_blank" rel="noopener noreferrer"
    onClick={event => { if (!validatedHttps(link)) event.preventDefault() }}>{label}</a>
}

export function LinkPreview({ link }: { link: string | null }) {
  const [state, setState] = useState<'idle' | 'active' | 'fallback'>('idle')
  const [hint, setHint] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const direct = useRef<HTMLAnchorElement>(null)
  useLayoutEffect(() => {
    if (state === 'active') heading.current?.focus()
    if (state === 'fallback') direct.current?.focus()
  }, [state])
  useEffect(() => {
    if (state !== 'active') return
    const timer = window.setTimeout(() => setHint(true), 8000)
    return () => window.clearTimeout(timer)
  }, [state])

  const url = link && validatedHttps(link)
  if (!link || !url) return <div className="preview-card-state"><p className="preview-empty muted">Kein Link in dieser Freigabe.</p></div>
  const blocked = knownBlocked(url)
  const sameOrigin = url.origin === window.location.origin

  return <>
    <div className="preview-header">
      <div><h2 ref={heading} tabIndex={-1}>Linkvorschau</h2><span className="muted">{url.hostname}</span></div>
      {!blocked && <DirectLink ref={direct} link={link} />}
    </div>
    {blocked && <div className="provider-fallback">
      <p className="blocked-message">Vorschau durch Anbieter blockiert <span aria-hidden="true">– </span><DirectLink link={link} /></p>
    </div>}
    {sameOrigin && <div className="preview-card-state"><p className="preview-empty">Dieser Link öffnet sich direkt in einem neuen Tab.</p></div>}
    {!blocked && !sameOrigin && state === 'idle' && <div className="preview-card-state">
      <p className="muted">Externe Inhalte werden aus Datenschutzgründen erst auf Klick geladen.</p>
      <button type="button" className="primary" onClick={() => setState('active')}>Vorschau von {url.hostname} laden</button>
    </div>}
    {state === 'active' && !blocked && !sameOrigin && <>
      <div className="preview-tools">
        <button type="button" className="secondary" onClick={() => setState('fallback')}>Vorschau fehlt?</button>
        {hint && <p role="status">Wenn der Inhalt fehlt, kannst du den Direktlink verwenden.</p>}
      </div>
      <iframe title={'Vorschau von ' + url.hostname} src={link} sandbox="allow-scripts" referrerPolicy="no-referrer" />
    </>}
    {state === 'fallback' && <div className="preview-card-state"><p className="preview-empty">Vorschau fehlt. Öffne die Seite über den Direktlink.</p></div>}
  </>
}

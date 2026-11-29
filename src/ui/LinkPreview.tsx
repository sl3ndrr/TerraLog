import { useEffect, useState } from 'react'
import { validatedHttps } from '../domain/validation'

function knownBlocked(url: URL) {
  const hostname = url.hostname.replace(/\.$/, '')
  return hostname === 'photos.google.com' || hostname === 'photos.app.goo.gl'
    || (hostname === 'goo.gl' && (url.pathname === '/photos' || url.pathname.startsWith('/photos/')))
}

export function DirectLink({ link, label = 'Direkt in neuem Tab öffnen' }: { link: string; label?: string }) {
  if (!validatedHttps(link)) return null
  return <a className="visit-link" href={link} target="_blank" rel="noopener noreferrer"
    onClick={event => { if (!validatedHttps(link)) event.preventDefault() }}>{label}</a>
}

export function LinkPreview({ link }: { link: string | null }) {
  const [state, setState] = useState<'idle' | 'active' | 'fallback'>('idle')
  const [hint, setHint] = useState(false)
  useEffect(() => {
    if (state !== 'active') return
    const timer = window.setTimeout(() => setHint(true), 8000)
    return () => window.clearTimeout(timer)
  }, [state])

  const url = link && validatedHttps(link)
  if (!link || !url) return <p className="preview-empty">Kein Link in dieser Freigabe.</p>
  const blocked = knownBlocked(url)
  const sameOrigin = url.origin === window.location.origin

  return <>
    <div className="preview-header">
      <div><h2>Linkvorschau</h2><span className="muted">{url.hostname}</span></div>
      {!blocked && <DirectLink link={link} />}
    </div>
    {blocked && <div className="provider-fallback">
      <p className="blocked-message">Vorschau durch Anbieter blockiert <span aria-hidden="true">– </span><DirectLink link={link} /></p>
    </div>}
    {sameOrigin && <p className="preview-empty">Dieser Link öffnet sich direkt in einem neuen Tab.</p>}
    {!blocked && !sameOrigin && state === 'idle' && <div className="preview-empty">
      <button type="button" className="primary" onClick={() => setState('active')}>Vorschau von {url.hostname} laden</button>
    </div>}
    {state === 'active' && !blocked && !sameOrigin && <>
      <div className="preview-tools">
        <button type="button" className="secondary" onClick={() => setState('fallback')}>Vorschau fehlt?</button>
        {hint && <p role="status">Wenn der Inhalt fehlt, kannst du den Direktlink verwenden.</p>}
      </div>
      <iframe title={'Vorschau von ' + url.hostname} src={link} sandbox="allow-scripts" referrerPolicy="no-referrer" />
    </>}
    {state === 'fallback' && <p className="preview-empty">Vorschau fehlt. Öffne die Seite über den Direktlink.</p>}
  </>
}

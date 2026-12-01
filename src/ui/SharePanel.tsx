import { useEffect, useMemo, useState } from 'react'
import type { CountryCatalog } from '../data/catalog'
import { formatDate, sortVisits } from '../domain/journal'
import type { AppStateV1, CountryDefinition, SharedPlaceV1, SharedVisitV1, SharePayloadV1, Visit } from '../domain/types'
import { validationMessage } from '../domain/validation'
import { encodeShare } from '../share/codec'
import { shareCountry, shareVisit } from '../share/snapshot'
import { Dialog } from './Dialog'
import { DirectLink } from './LinkPreview'

export type ShareRequest = { kind: 'visit'; visit: Visit } | { kind: 'country-highlight' }
interface Choice {
  visit: Visit
  selected: boolean
  includeNote: boolean
  note: string
  includeLink: boolean
}

interface ComposerProps {
  request: ShareRequest
  world: CountryCatalog
  country: CountryDefinition
  state: AppStateV1
  onClose: () => void
  onOpen: (address: string) => void
}

export function ShareComposer({ request, world, country, state, onClose, onOpen }: ComposerProps) {
  const [choices, setChoices] = useState<Choice[]>(() => {
    const visits = request.kind === 'visit'
      ? [request.visit]
      : sortVisits(state.visits.filter(entry => entry.target.countryId === country.id))
    return visits.map(visit => ({ visit, selected: request.kind === 'visit', includeNote: !!visit.note, note: visit.note, includeLink: !!visit.link }))
  })
  const [result, setResult] = useState<{ payload: SharePayloadV1; url?: string; error?: string }>()
  const [manual, setManual] = useState(false)
  const [copied, setCopied] = useState(false)
  const [previewAddress, setPreviewAddress] = useState<string>()
  const selectedCount = choices.filter(choice => choice.selected).length
  const built = useMemo(() => {
    const selected = choices.filter(choice => choice.selected)
      .map(choice => ({ visit: choice.visit, note: choice.includeNote ? choice.note : '', includeLink: choice.includeLink }))
    try {
      const payload = request.kind === 'visit'
        ? shareVisit(selected[0], state, country)
        : shareCountry(selected, state, country)
      const checked = world.validation.share.safeParse(payload)
      return checked.success ? { payload: checked.data } : { error: validationMessage(checked.error) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Die Freigabe konnte nicht erstellt werden.' }
    }
  }, [choices, country, request, state, world])

  useEffect(() => {
    const payload = built.payload
    if (!payload) return
    let active = true
    const site = new URL(import.meta.env.BASE_URL, window.location.origin)
    void encodeShare(payload, site, world.validation).then(url => {
      if (active) setResult({ payload, url })
    }, error => {
      if (active) setResult({ payload, error: error instanceof Error ? error.message : 'Freigabe konnte nicht erstellt werden.' })
    })
    return () => { active = false }
  }, [built.payload, world])

  const url = built.payload && result?.payload === built.payload ? result.url : undefined
  const encodeError = built.payload && result?.payload === built.payload ? result.error : undefined
  function change(id: string, update: Partial<Omit<Choice, 'visit'>>) {
    setChoices(values => values.map(choice => choice.visit.id === id ? { ...choice, ...update } : choice))
    setCopied(false)
    setManual(false)
  }

  async function copy() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setManual(false)
    } catch {
      setManual(true)
      setCopied(false)
    }
  }

  return <Dialog title={request.kind === 'visit' ? 'Besuch teilen' : 'Landes-Highlight teilen'} closing={!!previewAddress}
    onClose={() => { if (previewAddress) onOpen(previewAddress); else onClose() }}>
    <p className="share-privacy-note">Jede Person mit dem vollständigen Link kann die ausgewählten Inhalte lesen und weitergeben.</p>
    <div className="share-place-header">
      <p className="share-place-title">{country.name}</p>
      {request.kind === 'country-highlight' && <span className="count-pill">{selectedCount} von 3 möglichen Besuchen ausgewählt</span>}
    </div>
    {choices.map(choice => {
      const { visit } = choice
      const title = (visit.target.kind === 'city'
        ? state.cities.find(city => visit.target.kind === 'city' && city.id === visit.target.cityId)?.name ?? country.name
        : country.name) + ' · ' + formatDate(visit.date)
      const noteId = 'share-note-' + visit.id
      return <section key={visit.id} className="share-choice">
        {request.kind === 'country-highlight' ? <label className="checkbox-row">
          <input type="checkbox" checked={choice.selected} disabled={!choice.selected && selectedCount >= 3}
            onChange={event => change(visit.id, { selected: event.target.checked })} />{title}
        </label> : <h3>{title}</h3>}
        {choice.selected && <>
          {!!visit.note && <label className="checkbox-row">
            <input type="checkbox" checked={choice.includeNote}
              onChange={event => change(visit.id, { includeNote: event.target.checked })} />Notiz einbeziehen
          </label>}
          {choice.includeNote && <div className="form-field">
            <label htmlFor={noteId}>Notiz in der Freigabe</label>
            <textarea id={noteId} rows={3} value={choice.note}
              onChange={event => change(visit.id, { note: event.target.value })} />
          </div>}
          {visit.link && <label className="checkbox-row share-link-choice">
            <input type="checkbox" checked={choice.includeLink}
              onChange={event => change(visit.id, { includeLink: event.target.checked })} />
            <span>Link einbeziehen{choice.includeLink && <small>{visit.link}</small>}</span>
          </label>}
        </>}
      </section>
    })}
    {(built.error || encodeError) && <p className="form-error" role="alert">{built.error ?? encodeError}</p>}
    <div className="actions">
      <button type="button" className="primary" onClick={() => { void copy() }} disabled={!url}>Link kopieren</button>
      {url && <a className="button-link secondary" href={url} onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        setPreviewAddress(url)
      }}>Geteilte Ansicht</a>}
    </div>
    {copied && <p role="status" className="status-banner">Link kopiert.</p>}
    {manual && url && <div className="form-field">
      <label htmlFor="share-copy-fallback">Freigabelink manuell kopieren</label>
      <input id="share-copy-fallback" type="text" readOnly value={url} autoFocus onFocus={event => event.currentTarget.select()} />
    </div>}
  </Dialog>
}

export function sharedContent(payload: SharePayloadV1, selected: number | null): { place: SharedPlaceV1; visit?: SharedVisitV1 } {
  if (payload.kind === 'visit') return { place: payload.visit.place, visit: payload.visit }
  if (selected !== null && payload.visits[selected]) {
    const visit = payload.visits[selected]
    return { place: visit.place, visit }
  }
  return { place: payload.country }
}

export function SharedDetails({ payload, selection, onSelect, country }: {
  payload: SharePayloadV1; selection: number | null; onSelect: (selection: number | null) => void; country: CountryDefinition
}) {
  const { place, visit } = sharedContent(payload, selection)
  const countryName = place.kind === 'city' ? country.name : undefined
  return <>
    <p className="muted share-kicker">Geteilte Ansicht</p>
    <h2 tabIndex={-1} data-detail-title>{place.name}</h2>
    {countryName && <p className="muted place-meta">{countryName}</p>}
    {payload.kind === 'country-highlight' && payload.visits.length > 0 && <label className="shared-selection">
      Geteilter Ort
      <select value={selection === null ? '' : String(selection)}
        onChange={event => onSelect(event.target.value === '' ? null : Number(event.target.value))}>
        <option value="">Landeskarte</option>
        {payload.visits.map((entry, index) => <option key={index} value={index}>{entry.place.name} · {formatDate(entry.date)}</option>)}
      </select>
    </label>}
    {visit && <article className="shared-note">
      <h3>{formatDate(visit.date)}</h3>
      {visit.note && <p className="visit-note">{visit.note}</p>}
      {visit.link && <DirectLink link={visit.link} label="Geteilten Link öffnen" />}
    </article>}
  </>
}

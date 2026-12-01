import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { loadCities } from '../data/catalog'
import type { CountryCatalog } from '../data/catalog'
import { journalError } from '../data/storage'
import type { Commit } from '../data/useJournal'
import { formatDate, markCity, rememberCity, removeVisit, saveVisit, tracking, updateCountry, visitsFor, visitedPlaces } from '../domain/journal'
import type { AppStateV1, CityPackV1, Coordinates, CountryDefinition, SavedCity, Target, Visit } from '../domain/types'
import { nameSchema, pointSchema, roundCoordinates, validationMessage } from '../domain/validation'
import { DirectLink } from './LinkPreview'
import { PlaceSearch } from './PlaceSearch'
import type { ShareRequest } from './SharePanel'
import { VisitEditor } from './VisitEditor'
import { usePresence } from './presence'

interface Props {
  state: AppStateV1
  revision: number
  world: CountryCatalog
  country: CountryDefinition
  target: Target
  city: SavedCity | undefined
  visited: ReturnType<typeof visitedPlaces>
  commit: Commit
  writable: boolean
  onCountry: () => void
  onCity: (city: SavedCity) => void
  onPick: (enabled: boolean) => void
  picked: Coordinates | undefined
  picking: boolean
  onShare: (request: ShareRequest, trigger: HTMLElement) => void
  guardDraft: (action: () => void) => void
  onDraftChange: (dirty: boolean, busy: boolean) => void
  onEditingChange: (editing: boolean) => void
}

function OwnPlace({ country, picked, picking, writable, onPick, onSave, onCancel }: {
  country: CountryDefinition
  picked: Coordinates | undefined
  picking: boolean
  writable: boolean
  onPick: (enabled: boolean) => void
  onSave: (city: SavedCity) => Promise<void>
  onCancel: () => void
}) {
  const [name, setName] = useState('')
  const [lat, setLat] = useState('')
  const [lon, setLon] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  useEffect(() => {
    if (picked) { setLon(String(picked.lon)); setLat(String(picked.lat)) }
  }, [picked])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!writable || busy) return
    const point = pointSchema.safeParse({ lon: Number(lon), lat: Number(lat) })
    const validName = nameSchema.safeParse(name.trim())
    if (!validName.success || !point.success) {
      setError(!validName.success ? validationMessage(validName.error) : 'Bitte gültige Koordinaten eingeben.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave({
        id: 'own:' + crypto.randomUUID() as SavedCity['id'], countryId: country.id, name: validName.data,
        admin1: null, point: roundCoordinates(point.data), marked: false,
      })
    } catch (error) {
      setError(journalError(error))
      setBusy(false)
    }
  }

  return <form className="edit-form" onSubmit={submit}>
    <h3 ref={heading} tabIndex={-1}>Eigener Ort</h3>
    <p className="muted">Land <strong>{country.name}</strong></p>
    <label>Ortsname<input value={name} onChange={event => setName(event.target.value)} required /></label>
    <div className="date-fields">
      <label>Breitengrad<input type="number" inputMode="decimal" step="any" value={lat} min="-90" max="90"
        onChange={event => setLat(event.target.value)} required /></label>
      <label>Längengrad<input type="number" inputMode="decimal" step="any" value={lon} min="-180" max="180"
        onChange={event => setLon(event.target.value)} required /></label>
    </div>
    <button type="button" className="secondary" onClick={() => onPick(!picking)} aria-pressed={picking}>Auf Karte wählen</button>
    {error && <p role="alert" className="form-error">{error}</p>}
    {error && <details className="comparison-details">
      <summary>Ortsentwurf kopieren</summary>
      <textarea aria-label="Kopierbarer Ortsentwurf" value={[name, country.name, lat + ', ' + lon].join('\n')}
        readOnly onFocus={event => event.currentTarget.select()} />
    </details>}
    <div className="actions">
      <button className="primary" disabled={busy || !writable}>Ort speichern</button>
      <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Abbrechen</button>
    </div>
  </form>
}

function CityPicker({ world, country, saved, onCity, onOwn }: {
  world: CountryCatalog; country: CountryDefinition; saved: SavedCity[]
  onCity: (city: SavedCity) => void; onOwn: () => void
}) {
  const [request, setRequest] = useState(0)
  const [pack, setPack] = useState<CityPackV1>()
  const [error, setError] = useState(false)
  useEffect(() => {
    let disposed = false
    void loadCities(world, country.id).then(value => { if (!disposed) setPack(value) }, () => { if (!disposed) setError(true) })
    return () => { disposed = true }
  }, [world, country.id, request])

  const options = useMemo(() => {
    const places = new Map(pack?.cities.map(city => [city.id as SavedCity['id'], { ...city, countryId: country.id, marked: false } as SavedCity]))
    for (const city of saved) places.set(city.id, city)
    const counts = new Map<string, number>()
    const regions = new Map<string, number>()
    for (const { name, admin1 } of places.values()) {
      const key = name.toLocaleLowerCase('de')
      const region = key + '/' + admin1
      counts.set(key, (counts.get(key) ?? 0) + 1)
      regions.set(region, (regions.get(region) ?? 0) + 1)
    }
    return [...places.values()].map(city => {
      const key = city.name.toLocaleLowerCase('de')
      const region = city.admin1 ? 'Region ' + city.admin1 : city.id.startsWith('own:') ? 'Eigener Ort' : 'Region unbekannt'
      const coords = city.point.lat.toFixed(3) + '°, ' + city.point.lon.toFixed(3) + '°'
      const context = (counts.get(key) ?? 0) > 1
        ? region + ((regions.get(key + '/' + city.admin1) ?? 0) > 1 ? ' · ' + coords : '')
        : city.id.startsWith('own:') ? 'Eigener Ort' : undefined
      return { key: city.id, name: city.name, context, terms: city.name === 'Tokyo' ? 'Tokio' : undefined, value: city }
    })
  }, [pack, country.id, saved])

  return <div className="city-picker">
    {(!pack && !error) && <p role="status" className="muted">Städte werden geladen …</p>}
    {error && <div className="inline-notice">
      <p role="alert">Die Städte konnten nicht geladen werden.</p>
      <button type="button" className="secondary" onClick={() => { setError(false); setRequest(value => value + 1) }}>Erneut versuchen</button>
    </div>}
    <PlaceSearch label="Stadt suchen" placeholder="Stadt suchen" options={options} onSelect={onCity}
      empty="Kein Treffer. Du kannst einen eigenen Ort anlegen." />
    <button type="button" className="secondary" onClick={onOwn}>Eigenen Ort anlegen</button>
  </div>
}

export function PlaceDetails({ state, revision, world, country, target, city, visited, commit, writable,
  onCountry, onCity, onPick, picked, picking, onShare, guardDraft, onDraftChange, onEditingChange }: Props) {
  const [search, setSearch] = useState(false)
  const [own, setOwn] = useState(false)
  const [editor, setEditor] = useState<Visit | 'new' | null>(null)
  const [deletion, setDeletion] = useState<{ id: string; revision: number }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const entry = tracking(state, country.id)
  const cityMode = entry.cityMode
  const explicit = city ? city.marked : entry.marked
  const isVisited = city ? visited.cities.has(city.id) : visited.countries.has(country.id)
  const visits = visitsFor(state, target)
  const cityVisits = state.visits.filter(visit => visit.target.kind === 'city' && visit.target.countryId === country.id).length
  const countryCities = useMemo(() => state.cities.filter(place => place.countryId === country.id), [state.cities, country.id])
  const add = useRef<HTMLButtonElement>(null)
  const editTrigger = useRef<HTMLElement | null>(null)
  const editorPanel = useRef<HTMLDivElement>(null)
  const editorPresence = usePresence(editor ?? undefined, editorPanel, () => {
    if (document.activeElement && document.activeElement !== document.body) return
    const trigger = editTrigger.current?.isConnected ? editTrigger.current : add.current
    trigger?.focus({ preventScroll: true })
  })
  const editorVisible = editorPresence.value !== undefined
  useLayoutEffect(() => {
    onEditingChange(editorVisible)
    return () => { onEditingChange(false) }
  }, [editorVisible, onEditingChange])
  const editable = !city || cityMode
  const writeDisabled = busy || !writable

  async function perform(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try { await action() } catch (error) {
      setError(journalError(error))
    } finally {
      setBusy(false)
    }
  }

  return <>
    {city && <button type="button" className="text-button back-link" onClick={onCountry}>← {country.name}</button>}
    <div className="place-heading">
      <h2 data-detail-title tabIndex={-1}>{city?.name ?? country.name}</h2>
      <span className={'place-status' + (isVisited ? ' is-visited' : '')}>{isVisited ? '✓ Besucht' : 'Unbesucht'}</span>
    </div>
    {city && <p className="muted place-meta">{city.id.startsWith('own:') ? 'Eigener Ort' : [city.admin1 && 'Region ' + city.admin1, country.name].filter(Boolean).join(' · ')}</p>}
    {(!isVisited || explicit) ? null : <p className="muted">
      {visits.length ? 'Besucht durch Tagebucheinträge.' : 'Besucht durch erfasste Städte.'}
    </p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="place-primary-actions">
      {!editable ? <p className="muted">Städte erfassen ist für {country.name} ausgeschaltet.</p> : (
        <button type="button" className={explicit ? 'secondary' : 'primary'} disabled={writeDisabled}
          onClick={() => { void perform(() => commit(current => city
            ? markCity(current, city, !explicit) : updateCountry(current, country.id, { marked: !explicit }))) }}>
          {explicit ? 'Markierung entfernen' : city ? 'Stadt als besucht markieren' : 'Land als besucht markieren'}
        </button>
      )}
      {!city && <button type="button" className="text-button share-country" onClick={event =>
        onShare({ kind: 'country-highlight' }, event.currentTarget)}>Landes-Highlight teilen</button>}
    </div>
    {!city && <section className="place-section city-section">
      <div className="city-section-card">
        <label className="switch-row">
          <span><strong>Städte erfassen</strong><small>{cityVisits} {cityVisits === 1 ? 'Stadtbesuch' : 'Stadtbesuche'}</small></span>
          <input type="checkbox" role="switch" aria-label="Städte erfassen" checked={cityMode} disabled={writeDisabled}
            onChange={event => {
              const checked = event.target.checked
              if (!checked) { setSearch(false); setOwn(false); onPick(false) }
              void perform(() => commit(current => updateCountry(current, country.id, { cityMode: checked })))
            }} />
        </label>
        {cityMode && !search && !own && <button type="button" className="secondary" onClick={() => setSearch(true)}>Stadtauswahl öffnen</button>}
        {cityMode && search && !own && <CityPicker world={world} country={country} saved={countryCities} onCity={onCity} onOwn={() => setOwn(true)} />}
        {cityMode && own && <OwnPlace country={country} picked={picked} picking={picking} writable={writable} onPick={onPick}
          onSave={async city => {
            await commit(current => rememberCity(current, city), revision)
            onCity(city)
          }}
          onCancel={() => { onPick(false); setOwn(false) }} />}
        {cityMode && !search && countryCities.length > 0 && <ul className="saved-cities">
          {countryCities.map(place => <li key={place.id}>
            <button type="button" className="text-button" onClick={() => onCity(place)}>
              {visited.cities.has(place.id) && <span aria-label="Besucht">✓ </span>}{place.name}
            </button>
          </li>)}
        </ul>}
      </div>
    </section>}
    <section className="place-section journal-section">
      <div className="section-header-row">
        <h3>Tagebuch</h3>
        {visits.length > 0 && <span className="count-pill">{visits.length}</span>}
      </div>
      {editable && !editorVisible && <button type="button" ref={add} className="secondary" disabled={!writable} onClick={event => {
        editTrigger.current = event.currentTarget
        setEditor('new')
      }}>Besuch hinzufügen</button>}
      {editorPresence.value !== undefined && <div ref={editorPanel} className="editor-panel motion-panel"
        inert={editorPresence.closing} data-state={editorPresence.closing ? 'closing' : 'open'}>
        <VisitEditor key={editorPresence.value === 'new' ? 'new' : editorPresence.value.id}
          initial={editorPresence.value === 'new' ? undefined : editorPresence.value} revision={revision} writable={writable}
          onDraftChange={onDraftChange}
          onSave={async (fields, expected) => {
            const id = editor === 'new' || editor === null ? crypto.randomUUID() : editor.id
            if (!editable) throw new Error('Aktiviere zuerst den Stadtmodus für dieses Land.')
            await commit(current => saveVisit(current, { id, target, ...fields }, city), expected)
            onDraftChange(false, false)
            setEditor(null)
          }} onCancel={() => guardDraft(() => setEditor(null))} />
      </div>}
      {visits.length > 0 && <ol className="visit-list">
        {visits.map(visit => <li key={visit.id}>
          <strong className="visit-date-badge">{formatDate(visit.date)}</strong>
          {visit.note && <p className="visit-note">{visit.note}</p>}
          {visit.link && <DirectLink link={visit.link} label="Link öffnen ↗" />}
          <div className="visit-card-actions">
            {editable && deletion?.id !== visit.id && <>
              <button type="button" className="text-button" onClick={event => {
                if (editor !== 'new' && editor?.id === visit.id) return
                const trigger = event.currentTarget
                guardDraft(() => {
                  editTrigger.current = trigger
                  setEditor(visit)
                })
              }}>Bearbeiten</button>
              <button type="button" className="text-button" onClick={() => {
                const confirm = () => setDeletion({ id: visit.id, revision })
                if (editor !== 'new' && editor?.id === visit.id) guardDraft(() => { setEditor(null); confirm() })
                else confirm()
              }}>Löschen</button>
            </>}
            <button type="button" className="text-button" onClick={event =>
              onShare({ kind: 'visit', visit }, event.currentTarget)}>Besuch teilen</button>
          </div>
          {deletion?.id === visit.id && <div className="inline-notice">
            <p>Diesen Besuch löschen?</p>
            <div className="actions">
              <button type="button" className="danger" disabled={writeDisabled} onClick={() => { void perform(async () => {
                await commit(current => removeVisit(current, visit.id), deletion.revision)
                if (editor !== 'new' && editor?.id === visit.id) setEditor(null)
                setDeletion(undefined)
              }) }}>Besuch löschen</button>
              <button type="button" className="secondary" onClick={() => setDeletion(undefined)}>Abbrechen</button>
            </div>
          </div>}
        </li>)}
      </ol>}
    </section>
  </>
}

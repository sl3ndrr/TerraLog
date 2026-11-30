import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { loadWorld } from './data/catalog'
import type { WorldData } from './data/catalog'
import { journalError } from './data/storage'
import { useJournal } from './data/useJournal'
import { cityTarget, countryTarget, emptyState, targetKey, visitedPlaces } from './domain/journal'
import type { Coordinates, CountryDefinition, SavedCity, Target, Theme } from './domain/types'
import { WorldMap } from './map/WorldMap'
import type { MapFocus } from './map/camera'
import { useShareSession } from './share/session'
import { BackupPanel } from './ui/BackupPanel'
import { DetailLayout } from './ui/DetailLayout'
import { downloadRawJournal } from './ui/files'
import { PlaceDetails } from './ui/PlaceDetails'
import { PlaceSearch } from './ui/PlaceSearch'
import { Progress } from './ui/Progress'
import { ShareComposer } from './ui/SharePanel'
import type { ShareRequest } from './ui/SharePanel'
import { SharedView } from './ui/SharedView'

const firstState = emptyState()
const sources = import.meta.env.BASE_URL + 'attribution.txt'
type Modal = { kind: 'backup' } | { kind: 'share'; request: ShareRequest; country: CountryDefinition }

export function App() {
  const [world, setWorld] = useState<WorldData>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [selected, setSelected] = useState<Target | null>(null)
  const [candidate, setCandidate] = useState<SavedCity>()
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<Coordinates>()
  const [themeError, setThemeError] = useState('')
  const [modal, setModal] = useState<Modal>()
  const session = useShareSession(world?.validation)
  const journalMode = session.view?.mode === 'journal'
  const [journalMounted, setJournalMounted] = useState(journalMode)
  const returnedFromShare = useRef(!journalMode)
  const shareReturnFocus = useRef<HTMLElement | null>(null)
  const returnFocus = useRef<HTMLElement | SVGElement | null>(null)
  const journal = useJournal(journalMode, world?.validation)
  const state = journal.snapshot?.state ?? firstState

  useEffect(() => {
    let disposed = false
    void loadWorld().then(value => {
      if (!disposed) setWorld(value)
    }, () => {
      if (!disposed) setLoadError(true)
    })
    return () => { disposed = true }
  }, [loadAttempt])
  useEffect(() => { document.documentElement.dataset.theme = state.theme }, [state.theme])
  useLayoutEffect(() => {
    if (journalMode) {
      setJournalMounted(true)
      if (returnedFromShare.current) requestAnimationFrame(() => {
        const previous = shareReturnFocus.current
        if (previous?.isConnected) previous.focus({ preventScroll: true })
        else document.querySelector<HTMLInputElement>('.country-search input')?.focus({ preventScroll: true })
      })
    } else {
      setModal(undefined)
    }
    returnedFromShare.current = !journalMode
  }, [journalMode])
  useLayoutEffect(() => {
    if (session.view?.mode === 'invalid-share') document.querySelector<HTMLElement>('#share-error')?.focus()
  }, [session.view])
  useEffect(() => {
    const viewport = window.visualViewport
    let previousHeight = 0
    let scroll = 0
    const resize = () => {
      const height = viewport?.height ?? window.innerHeight
      document.documentElement.style.setProperty('--viewport-height', height + 'px')
      const active = document.activeElement
      if (height < previousHeight && (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)
        && active.closest('.edit-form')) {
        cancelAnimationFrame(scroll)
        scroll = requestAnimationFrame(() => {
          if (document.activeElement === active) active.scrollIntoView({ block: 'nearest' })
        })
      }
      previousHeight = height
    }
    resize()
    viewport?.addEventListener('resize', resize)
    window.addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(scroll)
      viewport?.removeEventListener('resize', resize)
      window.removeEventListener('resize', resize)
    }
  }, [])

  const visited = useMemo(() => visitedPlaces(state), [state])
  const enabledCountries = useMemo(() => new Set(state.countries.filter(entry => entry.cityMode).map(entry => entry.countryId)), [state.countries])
  const country = selected && world?.byId.get(selected.countryId)
  const city = selected?.kind === 'city' ? state.cities.find(entry => entry.id === selected.cityId)
    ?? (candidate?.id === selected.cityId ? candidate : undefined) : undefined
  const target = selected?.kind === 'city' && !city ? countryTarget(selected.countryId) : selected
  const activeCities = useMemo(() => {
    const visible = state.cities.filter(entry => visited.cities.has(entry.id) && enabledCountries.has(entry.countryId))
    if (city && enabledCountries.has(city.countryId) && !visible.some(entry => entry.id === city.id)) visible.push(city)
    return visible
  }, [state.cities, city, visited.cities, enabledCountries])
  const cityFocus = city && enabledCountries.has(city.countryId) ? city : undefined
  const focusId = cityFocus?.id
  const focusLon = cityFocus?.point.lon
  const focusLat = cityFocus?.point.lat
  const focus = useMemo<MapFocus | null>(() => {
    if (focusId && focusLon !== undefined && focusLat !== undefined) return { key: focusId, point: { lon: focusLon, lat: focusLat } }
    return country ? { key: country.id, point: country.focus, country } : null
  }, [focusId, focusLon, focusLat, country])
  const countryOptions = useMemo(() => world?.countries.map(entry => ({
    key: entry.id, name: entry.name, terms: entry.id, context: entry.id, value: entry.id,
  })).sort((a, b) => a.name.localeCompare(b.name, 'de')) ?? [], [world])

  function select(target: Target, city?: SavedCity) {
    if (!selected) {
      const active = document.activeElement
      returnFocus.current = active instanceof HTMLElement || active instanceof SVGElement ? active : null
    }
    setSelected(target)
    setCandidate(city)
    setPicking(false)
    setPicked(undefined)
  }

  function closeDetail() {
    setSelected(null)
    setCandidate(undefined)
    setPicking(false)
    setPicked(undefined)
    requestAnimationFrame(() => {
      const previous = returnFocus.current
      if (previous?.isConnected && previous !== document.body) previous.focus({ preventScroll: true })
      else document.querySelector<SVGSVGElement>('.world-map')?.focus({ preventScroll: true })
    })
  }

  useEffect(() => {
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return
      if (!journalMode) session.showJournal()
      else if (selected) closeDetail()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [selected, session, journalMode])

  async function theme(value: Theme) {
    setThemeError('')
    try {
      await journal.commit(current => ({ ...current, theme: value }))
    } catch (error) { setThemeError(journalError(error)) }
  }

  return (
    <main className="app-shell">
      <header className={'topbar' + (!journalMode ? ' is-shared' : '')}>
        <div className="brand">
          <span className="brand-pin" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <polygon points="15.5 8.5 13.4 13.4 8.5 15.5 10.6 10.6 15.5 8.5" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <h1>TerraLog</h1>
          <span className="brand-badge">Atlas</span>
        </div>
        {world && journalMounted && <div className="country-search" hidden={!journalMode}>
          <PlaceSearch label="Land oder Gebiet suchen" placeholder="Land oder Gebiet suchen" options={countryOptions}
            onSelect={id => select(countryTarget(id))} empty="Kein Land oder Gebiet gefunden." />
        </div>}
        {journalMounted && <div className="tools" hidden={!journalMode}>
          {world && <Progress countries={world.countries} visited={visited.countries} />}
          <label className="theme-control"><span className="sr-only">Farbschema</span>
            <select value={state.theme} onChange={event => { void theme(event.target.value as Theme) }} disabled={!journal.snapshot && !journal.issue}>
              <option value="system">System</option><option value="light">Hell</option><option value="dark">Dunkel</option>
            </select>
          </label>
        </div>}
        {!journalMode && <button type="button" className="secondary" onClick={session.showJournal}>Eigene Karte</button>}
      </header>
      {journalMode && (journal.issue || themeError) && <div className="storage-banner" role="alert">
        <span>{themeError || journal.issue?.message}</span>
        {journal.issue && <button type="button" className="secondary" onClick={journal.retry}>Erneut versuchen</button>}
        {journal.issue?.raw !== undefined && <button type="button" className="secondary"
          onClick={() => downloadRawJournal(journal.issue?.raw)}>Rohdaten herunterladen</button>}
      </div>}
      {world && journalMounted && <DetailLayout hidden={!journalMode} detailKey={target ? targetKey(target) : undefined} onClose={closeDetail}
            map={<WorldMap world={world} focus={focus} selected={target} visited={visited.countries} cities={activeCities}
              visitedCities={visited.cities}
              onSelect={target => select(target)} onPick={picking ? point => { setPicked(point); setPicking(false) } : undefined} />}
            detail={country && target && <PlaceDetails key={targetKey(target)} target={target} country={country} city={city}
              state={state} revision={journal.snapshot?.revision ?? 0} visited={visited} world={world} commit={journal.commit}
              onCountry={() => select(countryTarget(country.id))} onCity={city => select(cityTarget(city), city)}
              onPick={enabled => { if (enabled) setPicked(undefined); setPicking(enabled) }} picked={picked} picking={picking}
              onShare={(request, trigger) => {
                shareReturnFocus.current = trigger
                setModal({ kind: 'share', request, country })
              }} />} />}
      {session.view?.mode === 'share' && world
        && <SharedView key={session.address} world={world} payload={session.view.payload} onClose={session.showJournal} />}
      {session.view?.mode === 'invalid-share' && <section className="load-screen">
        <h2 id="share-error" tabIndex={-1}>{session.view.message}</h2>
      </section>}
      {(!world || !session.view) && <section className="load-screen">
          {loadError
            ? <><p role="alert">Die Weltkarte konnte nicht geladen werden.</p><button type="button" className="secondary"
              onClick={() => { setLoadError(false); setLoadAttempt(attempt => attempt + 1) }}>Erneut versuchen</button></>
            : <><span className="load-spinner" aria-hidden="true" /><p role="status">{world ? 'Reiselink wird geöffnet …' : 'Weltkarte wird geladen …'}</p></>}
        </section>}
      <footer className="footer">
        <span role="status">{journalMode && journal.saved ? <span className="save-status">{journal.saved}</span> : ''}</span>
        <div className="footer-actions">
          {world && journalMode && <button type="button" className="text-button" onClick={() => setModal({ kind: 'backup' })}>Backup</button>}
          <a href={sources} target="_blank" rel="noopener noreferrer">Datenquellen</a>
        </div>
      </footer>
      {world && journalMode && modal?.kind === 'backup' && <BackupPanel snapshot={journal.snapshot}
        validation={world.validation} commit={journal.commit} onClose={() => setModal(undefined)} />}
      {world && journalMode && modal?.kind === 'share' && <ShareComposer request={modal.request}
        country={modal.country} state={state} world={world} onClose={() => setModal(undefined)}
        onOpen={address => { setModal(undefined); session.openShare(address) }} />}
    </main>
  )
}

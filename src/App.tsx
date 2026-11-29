import { useEffect, useMemo, useRef, useState } from 'react'
import { loadWorld } from './data/catalog'
import type { WorldData } from './data/catalog'
import { journalError } from './data/storage'
import { useJournal } from './data/useJournal'
import { cityTarget, countryTarget, emptyState, targetKey, visitedPlaces } from './domain/journal'
import type { Coordinates, SavedCity, Target, Theme } from './domain/types'
import { WorldMap } from './map/WorldMap'
import type { MapFocus } from './map/camera'
import { DetailLayout } from './ui/DetailLayout'
import { downloadRawJournal } from './ui/files'
import { PlaceDetails } from './ui/PlaceDetails'
import { PlaceSearch } from './ui/PlaceSearch'
import { Progress } from './ui/Progress'

const firstState = emptyState()
const sources = import.meta.env.BASE_URL + 'attribution.txt'

export function App() {
  const [world, setWorld] = useState<WorldData>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [selected, setSelected] = useState<Target | null>(null)
  const [candidate, setCandidate] = useState<SavedCity>()
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<Coordinates>()
  const [themeError, setThemeError] = useState('')
  const returnFocus = useRef<HTMLElement | SVGElement | null>(null)
  const journal = useJournal(!!world, world?.validation)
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
  useEffect(() => {
    const viewport = window.visualViewport
    const resize = () => document.documentElement.style.setProperty('--viewport-height', (viewport?.height ?? window.innerHeight) + 'px')
    resize()
    viewport?.addEventListener('resize', resize)
    window.addEventListener('resize', resize)
    return () => {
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
  const focus = useMemo<MapFocus | null>(() => {
    if (city && enabledCountries.has(city.countryId)) return { key: city.id, point: city.point }
    return country ? { key: country.id, point: country.focus, country } : null
  }, [city, country, enabledCountries])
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
    if (!selected) return
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeDetail()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [selected])

  async function theme(value: Theme) {
    setThemeError('')
    try {
      await journal.commit(current => ({ ...current, theme: value }))
    } catch (error) { setThemeError(journalError(error)) }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-pin" aria-hidden="true" /><h1>TerraLog</h1></div>
        {world && <div className="country-search">
          <PlaceSearch label="Land oder Gebiet suchen" placeholder="Land oder Gebiet suchen" options={countryOptions}
            onSelect={id => select(countryTarget(id))} empty="Kein Land oder Gebiet gefunden." />
        </div>}
        <div className="tools">
          {world && <Progress countries={world.countries} visited={visited.countries} />}
          <label className="theme-control"><span className="sr-only">Farbschema</span>
            <select value={state.theme} onChange={event => { void theme(event.target.value as Theme) }} disabled={!journal.snapshot && !journal.issue}>
              <option value="system">System</option><option value="light">Hell</option><option value="dark">Dunkel</option>
            </select>
          </label>
        </div>
      </header>
      {(journal.issue || themeError) && <div className="storage-banner" role="alert">
        <span>{themeError || journal.issue?.message}</span>
        {journal.issue && <button type="button" className="secondary" onClick={journal.retry}>Erneut versuchen</button>}
        {journal.issue?.raw !== undefined && <button type="button" className="secondary"
          onClick={() => downloadRawJournal(journal.issue?.raw)}>Rohdaten herunterladen</button>}
      </div>}
      {world
        ? <DetailLayout detailKey={target ? targetKey(target) : undefined} onClose={closeDetail}
            map={<WorldMap world={world} focus={focus} selected={target} visited={visited.countries} cities={activeCities}
              onSelect={target => select(target)} onPick={picking ? point => { setPicked(point); setPicking(false) } : undefined} />}
            detail={country && target && <PlaceDetails key={targetKey(target)} target={target} country={country} city={city}
              state={state} revision={journal.snapshot?.revision ?? 0} visited={visited} world={world} commit={journal.commit}
              onCountry={() => select(countryTarget(country.id))} onCity={city => select(cityTarget(city), city)}
              onPick={enabled => { if (enabled) setPicked(undefined); setPicking(enabled) }} picked={picked} picking={picking} />} />
        : <section className="load-screen">
          {loadError
            ? <><p role="alert">Die Weltkarte konnte nicht geladen werden.</p><button type="button" className="secondary"
              onClick={() => { setLoadError(false); setLoadAttempt(attempt => attempt + 1) }}>Erneut versuchen</button></>
            : <p role="status">Weltkarte wird geladen …</p>}
        </section>}
      <footer className="footer">
        <span role="status">{journal.saved}</span>
        <a href={sources} target="_blank" rel="noopener noreferrer">Datenquellen</a>
      </footer>
    </main>
  )
}

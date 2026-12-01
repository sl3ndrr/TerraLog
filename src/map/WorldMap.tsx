import { memo, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FocusEvent, KeyboardEvent, MouseEvent, PointerEvent, Ref } from 'react'
import { geoGraticule10, geoPath } from 'd3-geo'
import { pointer, select } from 'd3-selection'
import 'd3-transition'
import { zoom, zoomIdentity, zoomTransform } from 'd3-zoom'
import type { ZoomBehavior, ZoomTransform } from 'd3-zoom'
import type { CountryCatalog, WorldGeometry } from '../data/catalog'
import type { ColorTheme } from '../data/useTheme'
import { cityTarget, countryTarget, targetKey } from '../domain/journal'
import { pointSchema, roundCoordinates } from '../domain/validation'
import type { CityId, Coordinates, CountryId, SavedCity, Target } from '../domain/types'
import { reducedMotionQuery, usePresence } from '../ui/presence'
import { cameraDuration, centeredCamera, fitFocusCamera, moveCamera, projectWorld } from './camera'
import type { Area, MapFocus, MapSize } from './camera'

export interface SharedMarker { name: string; point: Coordinates }
interface WorldMapProps {
  world: CountryCatalog
  geometry: WorldGeometry
  theme: ColorTheme
  focus: MapFocus | null
  selected: Target | null
  visited: ReadonlySet<CountryId>
  cities: SavedCity[]
  visitedCities?: ReadonlySet<CityId>
  sharedMarker?: SharedMarker
  sharedCountry?: CountryId
  onSelect?: (target: Target) => void
  onPick?: (point: Coordinates) => void
}

const sphere = { type: 'Sphere' } as const
const graticule = geoGraticule10()
type HoveredPlace = { name: string; target: Target }

function PlaceTooltip({ ref, visited, visitedCities }: {
  ref: Ref<(place: HoveredPlace | null) => void>
  visited: ReadonlySet<CountryId>
  visitedCities?: ReadonlySet<CityId>
}) {
  const [hovered, setHovered] = useState<HoveredPlace | null>(null)
  useImperativeHandle(ref, () => setHovered, [])
  const tooltip = useRef<HTMLDivElement>(null)
  const presence = usePresence(hovered ?? undefined, tooltip)
  const place = presence.value
  if (!place) return null
  const isVisited = place.target.kind === 'city' ? visitedCities?.has(place.target.cityId) : visited.has(place.target.countryId)
  return <div ref={tooltip} className="map-hover-pill motion-panel" aria-hidden="true"
    data-state={presence.closing ? 'closing' : 'open'}>
    <span>{place.name}</span>{isVisited && <span className="map-hover-badge">✓ Besucht</span>}
  </div>
}

function CountryHover({ ref }: { ref: Ref<(path: string | undefined) => void> }) {
  const [path, setPath] = useState<string>()
  useImperativeHandle(ref, () => setPath, [])
  const outline = useRef<SVGPathElement>(null)
  const presence = usePresence(path, outline)
  if (!presence.value) return null
  return <path ref={outline} d={presence.value} className="country-hover motion-panel"
    data-state={presence.closing ? 'closing' : 'open'} />
}

function statusDescription(visited: boolean | undefined, selected: boolean) {
  return (visited ? 'Besucht' : 'Unbesucht') + (selected ? ', ausgewählt' : '')
}

const activate = (event: KeyboardEvent, action: () => void) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    event.stopPropagation()
    action()
  }
}

export const WorldMap = memo(function WorldMap({ world, geometry, theme, focus, selected, visited, cities,
  visitedCities, sharedMarker, sharedCountry, onSelect, onPick }: WorldMapProps) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const group = useRef<SVGGElement>(null)
  const controlsArea = useRef<HTMLDivElement>(null)
  const behavior = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null)
  const [size, setSize] = useState<MapSize>({ width: 0, height: 0 })
  const [visibleWidth, setVisibleWidth] = useState(0)
  const previous = useRef<ReturnType<typeof projectWorld> | null>(null)
  const lastSize = useRef<MapSize | null>(null)
  const traveled = useRef<ReadonlySet<CountryId> | null>(null)
  const [pulses, setPulses] = useState<Set<CountryId>>(new Set())
  const reportHover = useRef<((place: HoveredPlace | null) => void) | null>(null)
  const reportCountryHover = useRef<((path: string | undefined) => void) | null>(null)

  useLayoutEffect(() => {
    const element = svg.current!
    const controls = controlsArea.current!
    const measure = () => {
      const { width, height } = element.getBoundingClientRect()
      if (width > 10 && height > 10) {
        setSize(old => old.width === width && old.height === height ? old : { width, height })
        setVisibleWidth(controls.getBoundingClientRect().width)
      }
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    observer.observe(controls)
    measure()
    return () => observer.disconnect()
  }, [])

  const projection = useMemo(() => size.width ? projectWorld(size) : null, [size])
  const rendered = useMemo(() => {
    if (!projection) return null
    const path = geoPath(projection).digits(2)
    const areas = geometry.features.map(area => ({ area, path: path(area) ?? '' }))
    const byId = new Map<CountryId, Area>()
    const points = new Map(world.countries.map(country => [country.id, projection([country.focus.lon, country.focus.lat])!]))
    for (const { area } of areas) {
      if (area.properties.countryId) byId.set(area.properties.countryId, area)
    }
    const dots = world.countries.filter(country => {
      const land = byId.get(country.id)
      return country.worldPoint || !land || path.area(land) < 26
    })
    return { areas, byId, points, dots, sphere: path(sphere) ?? '', grid: path(graticule) ?? '' }
  }, [geometry, projection, world])

  useLayoutEffect(() => {
    if (!projection || !group.current) return
    const element = svg.current!
    const drawing = group.current
    const { width, height } = size
    const selection = select<SVGSVGElement, unknown>(element)
    const motion = matchMedia(reducedMotionQuery)
    const controller = zoom<SVGSVGElement, unknown>()
      .duration(motion.matches ? 0 : cameraDuration)
      .extent([[0, 0], [width, height]])
      .translateExtent([[-width * 0.24, -height * 0.24], [width * 1.24, height * 1.24]])
      .scaleExtent([1, 32])
      .touchable(() => true)
      .clickDistance(5)
      .on('zoom', (event: { transform: ZoomTransform }) => {
        drawing.setAttribute('transform', event.transform.toString())
        drawing.style.setProperty('--marker-scale', String(1 / event.transform.k))
      })
    behavior.current = controller
    selection.call(controller)
    const interrupt = () => { selection.interrupt() }
    const updateMotion = () => {
      controller.duration(motion.matches ? 0 : cameraDuration)
      if (motion.matches) interrupt()
    }
    element.addEventListener('pointerdown', interrupt, true)
    element.addEventListener('wheel', interrupt, { capture: true, passive: true })
    motion.addEventListener('change', updateMotion)
    const oldProjection = previous.current
    const oldSize = lastSize.current
    const oldTransform = zoomTransform(element)
    if (oldProjection && oldSize && oldTransform.k > 1) {
      const oldCenter = oldTransform.invert([oldSize.width / 2, oldSize.height / 2])
      const location = oldProjection.invert?.(oldCenter)
      const center = location && projection(location)
      if (center?.every(Number.isFinite)) selection.call(controller.transform, centeredCamera(center[0], center[1], oldTransform.k, size))
    }
    previous.current = projection
    lastSize.current = size
    return () => {
      element.removeEventListener('pointerdown', interrupt, true)
      element.removeEventListener('wheel', interrupt, true)
      motion.removeEventListener('change', updateMotion)
      selection.interrupt().on('.zoom', null)
      behavior.current = null
    }
  }, [projection, size])

  useEffect(() => {
    if (!focus || !rendered || !projection || !behavior.current || !svg.current) return
    const controller = behavior.current
    const selection = select<SVGSVGElement, unknown>(svg.current)
    const area = focus.country && rendered.byId.get(focus.country.id)
    const camera = fitFocusCamera(focus, size, visibleWidth, projection, area)
    moveCamera(selection, drawing => controller.transform(drawing, camera))
  }, [focus, projection, rendered, size, visibleWidth])

  useEffect(() => {
    const from = traveled.current
    traveled.current = visited
    if (!from) return
    const added = new Set([...visited].filter(id => !from.has(id)))
    if (!added.size) return
    setPulses(added)
    const clear = window.setTimeout(() => setPulses(new Set()), 290)
    return () => { window.clearTimeout(clear); setPulses(new Set()) }
  }, [visited])

  function control(action: 'in' | 'out' | 'home' | [number, number]) {
    const element = svg.current
    const controller = behavior.current
    if (!element || !controller) return
    const selection = select<SVGSVGElement, unknown>(element)
    moveCamera(selection, drawing => {
      if (action === 'home') controller.transform(drawing, zoomIdentity)
      else if (Array.isArray(action)) {
        const k = zoomTransform(element).k
        controller.translateBy(drawing, action[0] / k, action[1] / k)
      } else controller.scaleBy(drawing, action === 'in' ? 1.65 : 1 / 1.65, [visibleWidth / 2, size.height / 2])
    })
  }

  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    const element = event.currentTarget
    if (onSelect && !onPick) {
      const isMap = event.target === element
      const enterPlaces = isMap && (event.key === 'Enter' || event.key === ' ')
      if (enterPlaces || !isMap) {
        const places = [...element.querySelectorAll<SVGElement>('[data-map-place]')]
          .sort((a, b) => (a.getAttribute('aria-label') ?? '').localeCompare(b.getAttribute('aria-label') ?? '', 'de'))
        const current = places.findIndex(place => place === event.target)
        const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
        const chosen = enterPlaces
          ? places.find(place => selected && place.dataset.mapPlace === targetKey(selected)) ?? places[0]
          : event.key.startsWith('Arrow') ? places[(current + step + places.length) % places.length]
            : event.key === 'Home' ? places[0] : event.key === 'End' ? places.at(-1) : undefined
        if (chosen) {
          event.preventDefault()
          chosen.focus({ preventScroll: true })
          revealPlace(chosen, element)
        } else if (!isMap && event.key === 'Escape') {
          event.preventDefault()
          element.focus({ preventScroll: true })
        }
        return
      }
    }
    if (event.target !== element) return
    const keys = { '+': 'in', '=': 'in', '-': 'out', '0': 'home', Home: 'home',
      ArrowLeft: [45, 0], ArrowRight: [-45, 0], ArrowUp: [0, 45], ArrowDown: [0, -45] } as const
    const action = keys[event.key as keyof typeof keys]
    if (!action) return
    event.preventDefault()
    control(typeof action === 'string' ? action : [action[0], action[1]])
  }

  function revealPlace(place: SVGElement, element: SVGSVGElement) {
    const controller = behavior.current
    const key = place.dataset.mapPlace
    if (!projection || !controller || !key) return
    const country = world.byId.get(key)
    const point = country?.focus ?? cities.find(city => city.id === key)?.point
    if (!point) return
    const [x, y] = zoomTransform(element).apply(projection([point.lon, point.lat])!)
    if (x >= 18 && x <= visibleWidth - 18 && y >= 18 && y <= size.height - 18) return
    const area = country && rendered?.byId.get(key)
    const camera = fitFocusCamera({ key, point, country }, size, visibleWidth, projection, area)
    moveCamera(select<SVGSVGElement, unknown>(element), drawing => controller.transform(drawing, camera))
  }

  const cursor = onPick ? ' is-picking' : ''
  const countryClick = (id: CountryId) => { if (!onPick) onSelect?.(countryTarget(id)) }
  const cityClick = (city: SavedCity) => { if (!onPick) onSelect?.(cityTarget(city)) }
  const selectedId = selected?.countryId ?? sharedCountry
  const selectedPath = rendered?.areas.find(({ area }) => area.properties.countryId === selectedId)?.path
  const dotIds = new Set(rendered?.dots.map(country => country.id))
  if (selected?.kind === 'country') dotIds.add(selected.countryId)
  function mapClick(event: MouseEvent<SVGSVGElement>) {
    if (!projection || !rendered) return
    const screen = pointer(event.nativeEvent, event.currentTarget)
    const camera = zoomTransform(event.currentTarget)
    if (onPick) {
      const coordinates = projection.invert?.(camera.invert(screen))
      if (!coordinates) return
      const point = pointSchema.safeParse({ lon: coordinates[0], lat: coordinates[1] })
      if (point.success) onPick(roundCoordinates(point.data))
      return
    }
    if (!onSelect || !(event.target instanceof SVGElement)) return

    // Visible shapes and marker cores take priority over overlapping, expanded hit areas.
    const direct = event.target.closest<SVGElement>('[data-country-id], [data-country-point], [data-city-id]')
    if (direct) return
    let nearest: Target | undefined
    let distance = 22 ** 2
    const consider = (target: Target, point: [number, number]) => {
      const [x, y] = camera.apply(point)
      const candidate = (screen[0] - x) ** 2 + (screen[1] - y) ** 2
      if (candidate < distance) {
        nearest = target
        distance = candidate
      }
    }
    for (const id of dotIds) consider(countryTarget(id), rendered.points.get(id)!)
    for (const city of cities) consider(cityTarget(city), projection([city.point.lon, city.point.lat])!)
    if (nearest) onSelect(nearest)
  }

  const setHighlight = (element: SVGElement, place: HoveredPlace | null) => {
    if (element instanceof SVGPathElement) reportCountryHover.current?.(place ? element.getAttribute('d') ?? undefined : undefined)
    else if (place) element.dataset.highlighted = 'true'
    else delete element.dataset.highlighted
    reportHover.current?.(place)
  }
  const highlightEvents = (name: string, target: Target) => ({
    onPointerEnter: (event: PointerEvent<SVGElement>) => setHighlight(event.currentTarget, { name, target }),
    onPointerLeave: (event: PointerEvent<SVGElement>) => {
      if (document.activeElement !== event.currentTarget) setHighlight(event.currentTarget, null)
    },
    onFocus: (event: FocusEvent<SVGElement>) => setHighlight(event.currentTarget, { name, target }),
    onBlur: (event: FocusEvent<SVGElement>) => setHighlight(event.currentTarget, null),
  })

  return (
    <div className={'map-stage' + cursor} data-map-color={theme}>
      <div className="map-background map-palette" data-palette="light" aria-hidden="true" />
      <div className="map-background map-palette map-dark-layer" data-palette="dark" aria-hidden="true" />
      {onSelect && <p id={id + '-keys'} className="sr-only">
        Plus und Minus zoomen. Eingabe öffnet die Ortsnavigation. Pfeiltasten wechseln den Ort, Eingabe öffnet die Details.
        Escape kehrt zur Kartensteuerung zurück.
      </p>}
      <svg ref={svg} className="world-map" role="group" aria-label="Weltkarte" tabIndex={0}
        aria-describedby={onSelect ? id + '-keys' : undefined}
        viewBox={size.width ? [0, 0, size.width, size.height].join(' ') : undefined}
        onKeyDown={keyboard} onClick={mapClick}>
        <defs>
          {(['light', 'dark'] as const).map(palette => <radialGradient key={palette} id={id + '-' + palette}
            className="map-palette" data-palette={palette} cy="48%" r="62%">
              <stop offset="0%" stopColor="var(--sea)" />
              <stop offset="100%" stopColor="var(--sea-deep)" />
            </radialGradient>)}
        </defs>
        <g ref={group} data-testid="map-camera" className="map-palette" data-palette="light"
          style={{ '--ocean-fill': 'url(#' + id + '-light)' } as CSSProperties}>
          {rendered && <g id={id + '-drawing'}>
            <path className="ocean" d={rendered.sphere} />
            <path className="graticule" d={rendered.grid} />
            {rendered.areas.map(({ area, path }) => {
              const id = area.properties.countryId
              const active = id !== null && id === selectedId
              const isVisited = id !== null && visited.has(id)
              const label = id !== null ? world.byId.get(id)?.name ?? id : ''
              const navigable = !!onSelect && id !== null && !dotIds.has(id)
              return id !== null
                ? <path key={id} d={path} data-country-id={id} className={'country-shape' + (isVisited ? ' is-visited' : '') + (active ? ' is-selected' : '')}
                    data-map-place={navigable ? id : undefined}
                    role={navigable ? 'button' : undefined} aria-label={navigable ? label : undefined}
                    aria-description={navigable ? statusDescription(isVisited, active) : undefined}
                    tabIndex={onSelect ? -1 : undefined}
                    {...highlightEvents(label, countryTarget(id))}
                    onClick={() => countryClick(id)} onKeyDown={event => activate(event, () => countryClick(id))} />
                : <path key="neutral" d={path} className="country-shape is-neutral" />
            })}
            {selectedPath && <g className="country-selection" key={selectedId} aria-hidden="true">
              <path className="country-selection-halo" d={selectedPath} />
              <path className="country-selection-edge" d={selectedPath} />
            </g>}
            <CountryHover ref={reportCountryHover} />
            {[...dotIds].map(id => {
              const [x, y] = rendered.points.get(id)!
              const label = world.byId.get(id)?.name ?? id
              const isVisited = visited.has(id)
              return <g key={id} transform={'translate(' + x + ',' + y + ')'} className={'country-marker' + (isVisited ? ' is-visited' : '') + (id === selectedId ? ' is-selected' : '')}
                data-country-point={id} data-pulse={pulses.has(id)} role={onSelect ? 'button' : undefined}
                data-map-place={onSelect ? id : undefined} tabIndex={onSelect ? -1 : undefined} aria-label={label}
                aria-description={onSelect ? statusDescription(isVisited, id === selectedId) : undefined}
                {...highlightEvents(label, countryTarget(id))}
                onClick={() => countryClick(id)} onKeyDown={event => activate(event, () => countryClick(id))}>
                <g className="marker-size"><circle className="marker-hit" r="22" /><circle className="marker-halo" r="9" />
                  <circle className="marker-core" r={id === selectedId ? 6 : 2.7} /></g>
              </g>
            })}
            {projection && cities.map(city => {
              const [x, y] = projection([city.point.lon, city.point.lat])!
              const active = selected?.kind === 'city' && city.id === selected.cityId
              return <g key={city.id} transform={'translate(' + x + ',' + y + ')'} data-city-id={city.id}
                className={'city-marker' + (active ? ' is-selected' : '')} role="button" data-map-place={city.id} tabIndex={-1} aria-label={city.name}
                aria-description={statusDescription(visitedCities?.has(city.id), active)}
                {...highlightEvents(city.name, cityTarget(city))}
                onClick={() => cityClick(city)} onKeyDown={event => activate(event, () => cityClick(city))}>
                <g className="marker-size"><circle className="marker-hit" r="22" /><circle className="marker-halo" r="11" />
                  <circle className="marker-core" r={active ? 7 : 5} /><circle className="marker-center" r="2" /></g>
              </g>
            })}
            {projection && sharedMarker && (() => {
              const [x, y] = projection([sharedMarker.point.lon, sharedMarker.point.lat])!
              return <g className="shared-marker is-selected" role="img" aria-label={sharedMarker.name}
                transform={'translate(' + x + ',' + y + ')'}>
                <g className="marker-size"><circle className="marker-halo" r="12" /><circle className="marker-core" r="7" /><circle className="marker-center" r="2" /></g>
              </g>
            })()}
          </g>}
          {rendered && <use href={'#' + id + '-drawing'} className="map-palette map-dark-layer"
            data-palette="dark" aria-hidden="true" focusable="false"
            style={{ '--ocean-fill': 'url(#' + id + '-dark)' } as CSSProperties} />}
        </g>
      </svg>
      <PlaceTooltip ref={reportHover} visited={visited} visitedCities={visitedCities} />
      <div className="map-controls-area" ref={controlsArea}>
        <div className="map-controls" aria-label="Kartensteuerung">
          <button type="button" aria-label="Vergrößern" onClick={() => control('in')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
          <button type="button" aria-label="Verkleinern" onClick={() => control('out')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
          <button type="button" aria-label="Weltansicht" onClick={() => control('home')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <ellipse cx="12" cy="12" rx="4" ry="9" />
              <line x1="3.5" y1="12" x2="20.5" y2="12" />
            </svg>
          </button>
        </div>
      </div>
      <div className={'map-legend' + (sharedMarker ? ' is-shared' : '')} aria-hidden="true">
        <span className="legend-item"><span className="legend-swatch" /> {sharedMarker ? 'Geteilter Ort' : 'Besucht'}</span>
        {!sharedMarker && cities.length > 0 && <span className="legend-item"><span className="legend-dot" /> Stadt</span>}
      </div>
      {onPick && <p className="pick-hint" role="status">Wähle einen Punkt auf der Karte.</p>}
    </div>
  )
})

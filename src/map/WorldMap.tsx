import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { geoGraticule10, geoPath } from 'd3-geo'
import { pointer, select } from 'd3-selection'
import 'd3-transition'
import { zoom, zoomIdentity, zoomTransform } from 'd3-zoom'
import type { ZoomBehavior, ZoomTransform } from 'd3-zoom'
import type { WorldData } from '../data/catalog'
import { cityTarget, countryTarget } from '../domain/journal'
import { pointSchema, roundCoordinates } from '../domain/validation'
import type { Coordinates, CountryId, SavedCity, Target } from '../domain/types'
import { centeredCamera, focusCamera, projectWorld } from './camera'
import type { Area, MapFocus, MapSize } from './camera'

export interface SharedMarker { name: string; point: Coordinates }
interface WorldMapProps {
  world: WorldData
  focus: MapFocus | null
  selected: Target | null
  visited: ReadonlySet<CountryId>
  cities: SavedCity[]
  sharedMarker?: SharedMarker
  sharedCountry?: CountryId
  onSelect?: (target: Target) => void
  onPick?: (point: Coordinates) => void
}

const sphere = { type: 'Sphere' } as const
const graticule = geoGraticule10()
const activate = (event: KeyboardEvent, action: () => void) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    event.stopPropagation()
    action()
  }
}

export const WorldMap = memo(function WorldMap({ world, focus, selected, visited, cities, sharedMarker, sharedCountry, onSelect, onPick }: WorldMapProps) {
  const svg = useRef<SVGSVGElement>(null)
  const group = useRef<SVGGElement>(null)
  const behavior = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null)
  const [size, setSize] = useState<MapSize>({ width: 0, height: 0 })
  const previous = useRef<ReturnType<typeof projectWorld> | null>(null)
  const lastSize = useRef<MapSize | null>(null)
  const traveled = useRef<ReadonlySet<CountryId> | null>(null)
  const [pulses, setPulses] = useState<Set<CountryId>>(new Set())

  useLayoutEffect(() => {
    const element = svg.current!
    const measure = () => {
      const { width, height } = element.getBoundingClientRect()
      if (width > 10 && height > 10) {
        setSize(old => old.width === width && old.height === height ? old : { width, height })
      }
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [])

  const projection = useMemo(() => size.width ? projectWorld(size) : null, [size])
  const rendered = useMemo(() => {
    if (!projection) return null
    const path = geoPath(projection).digits(2)
    const areas = world.geometry.features.map(area => ({ area, path: path(area) ?? '' }))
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
  }, [projection, world])

  useLayoutEffect(() => {
    if (!projection || !group.current) return
    const element = svg.current!
    const drawing = group.current
    const { width, height } = size
    const selection = select<SVGSVGElement, unknown>(element)
    const controller = zoom<SVGSVGElement, unknown>()
      .duration(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240)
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
      selection.interrupt().on('.zoom', null)
      behavior.current = null
    }
  }, [projection, size])

  useEffect(() => {
    if (!focus || !rendered || !projection || !behavior.current || !svg.current) return
    const controller = behavior.current
    const selection = select<SVGSVGElement, unknown>(svg.current).interrupt()
    const area = focus.country && rendered.byId.get(focus.country.id)
    const camera = focusCamera(focus, size, projection, area)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) selection.call(controller.transform, camera)
    else selection.transition().duration(240).call(controller.transform, camera)
  }, [focus, projection, rendered, size])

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
    if (!svg.current || !behavior.current) return
    const selection = select<SVGSVGElement, unknown>(svg.current).interrupt()
    if (action === 'home') selection.call(behavior.current.transform, zoomIdentity)
    else if (Array.isArray(action)) {
      const k = zoomTransform(svg.current).k
      selection.call(behavior.current.translateBy, action[0] / k, action[1] / k)
    } else selection.call(behavior.current.scaleBy, action === 'in' ? 1.65 : 1 / 1.65)
  }

  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (event.target !== event.currentTarget) return
    const keys = { '+': 'in', '=': 'in', '-': 'out', '0': 'home', Home: 'home',
      ArrowLeft: [45, 0], ArrowRight: [-45, 0], ArrowUp: [0, 45], ArrowDown: [0, -45] } as const
    const action = keys[event.key as keyof typeof keys]
    if (!action) return
    event.preventDefault()
    control(typeof action === 'string' ? action : [action[0], action[1]])
  }

  function pick(event: MouseEvent<SVGSVGElement>) {
    if (!onPick || !projection) return
    const screen = pointer(event.nativeEvent, event.currentTarget)
    const coordinates = projection.invert?.(zoomTransform(event.currentTarget).invert(screen))
    if (!coordinates) return
    const point = pointSchema.safeParse({ lon: coordinates[0], lat: coordinates[1] })
    if (point.success) onPick(roundCoordinates(point.data))
  }

  const cursor = onPick ? ' is-picking' : ''
  const countryClick = (id: CountryId) => { if (!onPick) onSelect?.(countryTarget(id)) }
  const cityClick = (city: SavedCity) => { if (!onPick) onSelect?.(cityTarget(city)) }
  const selectedId = selected?.countryId ?? sharedCountry
  const dotIds = new Set(rendered?.dots.map(country => country.id))
  if (selected?.kind === 'country') dotIds.add(selected.countryId)

  return (
    <div className={'map-stage' + cursor}>
      <svg ref={svg} className="world-map" role="group" aria-label="Weltkarte" tabIndex={0}
        viewBox={size.width ? [0, 0, size.width, size.height].join(' ') : undefined}
        onKeyDown={keyboard} onClick={pick}>
        <g ref={group} data-testid="map-camera">
          {rendered && <>
            <path className="ocean" d={rendered.sphere} />
            <path className="graticule" d={rendered.grid} />
            {rendered.areas.map(({ area, path }) => {
              const id = area.properties.countryId
              const active = id !== null && id === selectedId
              const isVisited = id !== null && visited.has(id)
              return id !== null
                ? <path key={id} d={path} data-country-id={id} className={'country-shape' + (isVisited ? ' is-visited' : '') + (active ? ' is-selected' : '')}
                    role={onSelect ? 'button' : undefined} aria-label={world.byId.get(id)?.name}
                    tabIndex={onSelect ? -1 : undefined} onClick={() => countryClick(id)} onKeyDown={event => activate(event, () => countryClick(id))} />
                : <path key="neutral" d={path} className="country-shape is-neutral" />
            })}
            {[...dotIds].map(id => {
              const [x, y] = rendered.points.get(id)!
              return <g key={id} transform={'translate(' + x + ',' + y + ')'} className={'country-marker' + (visited.has(id) ? ' is-visited' : '') + (id === selectedId ? ' is-selected' : '')}
                data-country-point={id} data-pulse={pulses.has(id)} role={onSelect ? 'button' : undefined}
                tabIndex={onSelect ? -1 : undefined} aria-label={world.byId.get(id)?.name}
                onClick={() => countryClick(id)} onKeyDown={event => activate(event, () => countryClick(id))}>
                <g className="marker-size"><circle className="marker-hit" r="9" /><circle className="marker-core" r={id === selectedId ? 6 : 2.7} /></g>
              </g>
            })}
            {projection && cities.map(city => {
              const [x, y] = projection([city.point.lon, city.point.lat])!
              const active = selected?.kind === 'city' && city.id === selected.cityId
              return <g key={city.id} transform={'translate(' + x + ',' + y + ')'} data-city-id={city.id}
                className={'city-marker' + (active ? ' is-selected' : '')} role="button" tabIndex={-1} aria-label={city.name}
                onClick={() => cityClick(city)} onKeyDown={event => activate(event, () => cityClick(city))}>
                <g className="marker-size"><circle className="marker-hit" r="12" /><circle className="marker-core" r={active ? 7 : 5} /><circle className="marker-center" r="2" /></g>
              </g>
            })}
            {projection && sharedMarker && (() => {
              const [x, y] = projection([sharedMarker.point.lon, sharedMarker.point.lat])!
              return <g className="shared-marker is-selected" role="img" aria-label={sharedMarker.name}
                transform={'translate(' + x + ',' + y + ')'}>
                <g className="marker-size"><circle className="marker-halo" r="12" /><circle className="marker-core" r="7" /><circle className="marker-center" r="2" /></g>
              </g>
            })()}
          </>}
        </g>
      </svg>
      <div className="map-controls" aria-label="Kartensteuerung">
        <button type="button" aria-label="Vergrößern" onClick={() => control('in')}>+</button>
        <button type="button" aria-label="Verkleinern" onClick={() => control('out')}>−</button>
        <button type="button" aria-label="Weltansicht" onClick={() => control('home')}>⌂</button>
      </div>
      <div className={'map-legend' + (sharedMarker ? ' is-shared' : '')} aria-hidden="true">
        <span /> {sharedMarker ? 'Geteilter Ort' : 'Besucht'}
      </div>
      {onPick && <p className="pick-hint" role="status">Wähle einen Punkt auf der Karte.</p>}
    </div>
  )
})

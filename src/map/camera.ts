import { geoEqualEarth, geoPath } from 'd3-geo'
import { zoomIdentity } from 'd3-zoom'
import type { Feature, MultiPolygon, Polygon } from 'geojson'
import type { GeoProjection } from 'd3-geo'
import type { Selection } from 'd3-selection'
import type { LandProperties } from '../data/catalog'
import type { Coordinates, CountryDefinition } from '../domain/types'
import { reducedMotionQuery } from '../ui/presence'

export interface MapSize { width: number; height: number }
export interface MapFocus {
  key: string
  point: Coordinates
  country?: CountryDefinition
  zoom?: number
}
export type Area = Feature<Polygon | MultiPolygon, LandProperties>
export const cameraDuration = 240
type MapSelection = Selection<SVGSVGElement, unknown, null, undefined>

export function moveCamera(selection: MapSelection, update: (camera: MapSelection | ReturnType<MapSelection['transition']>) => void) {
  selection.interrupt()
  if (matchMedia(reducedMotionQuery).matches) update(selection)
  else update(selection.transition().duration(cameraDuration).ease(time => 1 - (1 - time) ** 3))
}

export function projectWorld({ width, height }: MapSize) {
  const padding = Math.min(18, Math.min(width, height) * 0.06)
  return geoEqualEarth().fitExtent([[padding, padding], [width - padding, height - padding]], { type: 'Sphere' })
}

export function centeredCamera(x: number, y: number, scale: number, size: MapSize) {
  const k = Math.max(1, Math.min(32, scale))
  const constrain = (axis: number, span: number) =>
    Math.max(span * (1 - k * 1.24), Math.min(span * k * 0.24, span / 2 - axis * k))
  return zoomIdentity.translate(constrain(x, size.width), constrain(y, size.height)).scale(k)
}

export function focusCamera(focus: MapFocus, size: MapSize, projection: GeoProjection, area?: Area) {
  const [x, y] = projection([focus.point.lon, focus.point.lat])!
  if (!focus.country || !area) return centeredCamera(x, y, focus.zoom ?? focus.country?.focusZoom ?? 14, size)

  const path = geoPath(projection)
  const [[x0, y0], [x1, y1]] = path.bounds(area)
  const w = Math.max(1, x1 - x0)
  const h = Math.max(1, y1 - y0)
  const center = [(x0 + x1) / 2, (y0 + y1) / 2]
  const dispersed = w > size.width * 0.7 || Math.abs(x - center[0]) > w * 0.34 || Math.abs(y - center[1]) > h * 0.38
  if (dispersed && focus.country.id !== 'AQ') return centeredCamera(x, y, focus.country.focusZoom, size)
  const scale = Math.min(size.width * 0.66 / w, size.height * 0.68 / h)
  if (scale > 32 || focus.country.worldPoint) return centeredCamera(x, y, Math.min(32, Math.max(scale, focus.country.focusZoom)), size)
  return centeredCamera(center[0], center[1], scale, size)
}

export function fitFocusCamera(focus: MapFocus, size: MapSize, visibleWidth: number, projection: GeoProjection, area?: Area) {
  if (visibleWidth <= 0 || visibleWidth >= size.width) return focusCamera(focus, size, projection, area)
  const visibleSize = { width: visibleWidth, height: size.height }
  const visibleProjection = projectWorld(visibleSize)
  const camera = focusCamera(focus, visibleSize, visibleProjection, area)
  // Fit to the space beside the drawer while drawing on the full-width SVG.
  const center = visibleProjection.invert!(camera.invert([visibleWidth / 2, size.height / 2]))!
  const [x, y] = projection(center)!
  const scale = Math.max(1, Math.min(32, camera.k * visibleProjection.scale() / projection.scale()))
  return zoomIdentity.translate(visibleWidth / 2 - x * scale, size.height / 2 - y * scale).scale(scale)
}

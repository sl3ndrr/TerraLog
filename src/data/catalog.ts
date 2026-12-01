import { feature } from 'topojson-client'
import { z } from 'zod'
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import { catalogSchema, createValidation } from '../domain/validation'
import type { CityPackV1, CountryDefinition, CountryId } from '../domain/types'

const properties = z.strictObject({ countryId: z.string().nullable() })
const arcIndex = z.int()
const ring = z.array(arcIndex).min(1)
const polygon = z.array(ring).min(1)
const geometry = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), properties, arcs: polygon }),
  z.object({ type: z.literal('MultiPolygon'), properties, arcs: z.array(polygon).min(1) }),
])
const pair = z.tuple([z.number(), z.number()])
const topology = z.object({
  type: z.literal('Topology'),
  transform: z.object({ scale: pair, translate: pair }),
  arcs: z.array(z.array(pair).min(2)).min(1),
  objects: z.object({ countries: z.object({ type: z.literal('GeometryCollection'), geometries: z.array(geometry).min(1) }) }),
})

export type LandProperties = z.infer<typeof properties>
export type WorldGeometry = FeatureCollection<Polygon | MultiPolygon, LandProperties>
export interface CountryCatalog {
  countries: CountryDefinition[]
  byId: ReadonlyMap<CountryId, CountryDefinition>
  validation: ReturnType<typeof createValidation>
}

const dataRoot = import.meta.env.BASE_URL + 'data/v1/'
async function readAsset(path: string): Promise<unknown> {
  const response = await fetch(dataRoot + path)
  if (!response.ok) throw new Error('Kartendaten konnten nicht geladen werden (HTTP ' + response.status + ').')
  return response.json()
}

let catalogRequest: Promise<CountryCatalog> | undefined
export function loadCatalog() {
  catalogRequest ??= readAsset('countries.json').then(raw => {
    const countries = catalogSchema.parse(raw)
    const byId = new Map(countries.map(country => [country.id, country]))
    return { countries, byId, validation: createValidation(new Set(byId.keys())) }
  }).catch(error => {
    catalogRequest = undefined
    throw error
  })
  return catalogRequest
}

let geometryRequest: Promise<WorldGeometry> | undefined
export function loadGeometry() {
  geometryRequest ??= Promise.all([loadCatalog(), readAsset('world.topo.json')]).then(([{ byId }, rawMap]) => {
    const topo = topology.parse(rawMap)
    for (const shape of topo.objects.countries.geometries) {
      const code = shape.properties.countryId
      const indexes = shape.type === 'Polygon' ? shape.arcs.flat() : shape.arcs.flat(2)
      if ((code !== null && !byId.has(code)) || indexes.some(index => (index < 0 ? -index - 1 : index) >= topo.arcs.length)) {
        throw new Error('Weltgeometrie enthält eine ungültige Referenz.')
      }
    }
    return feature(topo, topo.objects.countries) as WorldGeometry
  }).catch(error => {
    geometryRequest = undefined
    throw error
  })
  return geometryRequest
}

const cityRequests = new Map<CountryId, Promise<CityPackV1>>()
export function loadCities(world: CountryCatalog, countryId: CountryId): Promise<CityPackV1> {
  if (!world.byId.has(countryId)) return Promise.reject(new Error('Land fehlt im Ortskatalog.'))
  const existing = cityRequests.get(countryId)
  if (existing) return existing
  const request = readAsset('cities/' + countryId + '.json').then(raw => {
    const pack = world.validation.cityPack.parse(raw)
    if (pack.countryId !== countryId) throw new Error('Das Städtepaket gehört zu einem anderen Land.')
    return pack
  }).catch(error => {
    cityRequests.delete(countryId)
    throw error
  })
  cityRequests.set(countryId, request)
  return request
}

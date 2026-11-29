import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import mapshaper from 'mapshaper'

const root = new URL('../', import.meta.url)
const readJson = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'))
const writeJson = (path, value) => writeFile(new URL(path, root), JSON.stringify(value) + '\n')
const source = await readJson('data/sources.lock.json')

// Verify both inputs before generating or overwriting any public files.
const archives = {}
for (const [name, entry] of Object.entries(source.archives)) {
  const raw = await readFile(new URL('data/vendor/' + name, root))
  const sha256 = createHash('sha256').update(raw).digest('hex')
  assert.equal(sha256, entry.sha256, 'Falsche SHA-256-Prüfsumme für ' + name)
  archives[name] = unzipSync(raw)
}

const countries = await readJson('data/country-registry.json')
const mapping = await readJson('data/map-units.json')
const countryIds = new Set(countries.map(country => country.id))
const shapeName = 'ne_50m_admin_0_map_units'
const shape = archives[shapeName + '.zip']
const input = Object.fromEntries(['shp', 'dbf', 'prj', 'cpg'].map(extension => {
  const key = shapeName + '.' + extension
  return [key, Buffer.from(shape[key])]
}))
const imported = await mapshaper.applyCommands(
  '-i ' + shapeName + '.shp -o units.json format=geojson gj2008',
  input,
)
const units = JSON.parse(imported['units.json'])
const seen = new Set()
for (const unit of units.features) {
  const key = String(unit.properties.NE_ID)
  assert(!seen.has(key), 'Doppelte Natural-Earth-Quell-ID ' + key)
  assert(Object.hasOwn(mapping, key), 'Fehlende Zuordnung für Natural-Earth-Quell-ID ' + key)
  const countryId = mapping[key]
  assert(countryId === null || countryIds.has(countryId), 'Ungültige Ziel-ID für ' + key)
  seen.add(key)
  unit.properties = { countryId }
}
assert.equal(seen.size, Object.keys(mapping).length, 'Nicht zuordenbare Einträge im Mapping')

const output = await mapshaper.applyCommands(
  '-i countries.json -dissolve countryId -simplify 59% keep-shapes -o world.topo.json format=topojson quantization=100000',
  { 'countries.json': JSON.stringify(units) },
)
const world = JSON.parse(output['world.topo.json'])

const cityGroups = new Map(countries.map(country => [country.id, []]))
const cityRows = new TextDecoder('utf-8', { fatal: true }).decode(archives['cities15000.zip']['cities15000.txt'])
for (const line of cityRows.split(/\r?\n/)) {
  if (!line) continue
  const [rawId, name, , , lat, lon, , featureCode, countryId, , admin1, , , , population] = line.split('\t')
  const cities = cityGroups.get(countryId)
  if (!cities) continue
  const id = Number(rawId)
  const point = { lon: Number(Number(lon).toFixed(5)), lat: Number(Number(lat).toFixed(5)) }
  cities.push({ id, name, admin1: admin1 || null, point, capital: featureCode === 'PPLC', population: Number(population) })
}

await mkdir(new URL('public/data/v1/cities/', root), { recursive: true })
await writeJson('public/data/v1/countries.json', countries)
await writeJson('public/data/v1/world.topo.json', world)
await Promise.all([...cityGroups].map(([countryId, cities]) => {
  cities.sort((a, b) => Number(b.capital) - Number(a.capital) || b.population - a.population || a.id - b.id)
  return writeJson('public/data/v1/cities/' + countryId + '.json', {
    version: 1,
    countryId,
    cities: cities.slice(0, 150).map(({ id, name, admin1, point }) => ({ id: 'gn:' + id, name, admin1, point })),
  })
}))
console.log(countries.length + ' Ziele, ' + seen.size + ' Karteneinheiten und ' + cityGroups.size + ' Städtepakete erzeugt.')

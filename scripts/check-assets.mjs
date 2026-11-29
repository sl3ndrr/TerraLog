import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { geoArea, geoContains } from 'd3-geo'
import { feature } from 'topojson-client'

const dist = new URL('../dist/', import.meta.url)
const read = file => readFile(new URL(file, dist))
const json = async file => JSON.parse(await read(file))
const gzip = bytes => gzipSync(bytes, { level: 9 }).length
const report = (label, bytes, limit) => {
  assert(bytes <= limit * 1024, label + ' überschreitet ' + limit + ' KiB (' + (bytes / 1024).toFixed(2) + ' KiB)')
  console.log(label + ': ' + (bytes / 1024).toFixed(2) + ' / ' + limit + ' KiB (Gzip)')
}

const html = await read('index.html')
const base = '/TerraLog/'
const manifest = await json('.vite/manifest.json')
const visited = new Set()
const initialAssets = new Set()
function follow(key) {
  if (visited.has(key)) return
  visited.add(key)
  const entry = manifest[key]
  assert(entry, 'Manifest-Eintrag fehlt: ' + key)
  initialAssets.add(entry.file)
  for (const css of entry.css ?? []) initialAssets.add(css)
  for (const dependency of entry.imports ?? []) follow(dependency)
}
assert(manifest['index.html']?.isEntry, 'HTML-Einstieg fehlt im Manifest')
follow('index.html')
for (const match of html.toString().matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
  assert(match[1].startsWith(base), 'Asset außerhalb des Pages-Basispfads: ' + match[1])
  const file = match[1].slice(base.length)
  if (/\.(?:css|js)$/.test(file)) initialAssets.add(file)
}
const initialBytes = await Promise.all([...initialAssets].map(async file => gzip(await read(file))))
report('Initiales HTML, CSS und JS', gzip(html) + initialBytes.reduce((a, b) => a + b, 0), 220)

const data = 'data/v1/'
report('Weltgeometrie', gzip(await read(data + 'world.topo.json')), 180)
report('Länderkatalog', gzip(await read(data + 'countries.json')), 35)
assert((await read('attribution.txt')).toString().includes('CC BY 4.0'))

const countries = await json(data + 'countries.json')
const registry = JSON.parse(await readFile(new URL('../data/country-registry.json', import.meta.url), 'utf8'))
assert.deepEqual(countries, registry)
const ids = new Set(countries.map(country => country.id))
assert.equal(countries.length, 250)
assert.equal(ids.size, 250)
assert.equal(countries.filter(country => country.countsForProgress).length, 195)
for (const id of ['VA', 'PS', 'XK', 'TW', 'TV']) assert(ids.has(id), 'Sonderziel fehlt: ' + id)

const coordinates = ({ lon, lat }) =>
  Number.isFinite(lon) && lon >= -180 && lon <= 180 && Number.isFinite(lat) && lat >= -90 && lat <= 90
const topo = await json(data + 'world.topo.json')
assert(topo.transform && topo.arcs.length > 0, 'Quantisierte Topologie erwartet')
const byId = new Map()
for (const area of feature(topo, topo.objects.countries).features) {
  const id = area.properties.countryId
  assert(id === null || ids.has(id), 'Unbekannter Code auf Geometrie: ' + id)
  assert(!byId.has(id), 'Nicht vereinigte Polygone für ' + id)
  byId.set(id, area)
  const { type, coordinates: rings } = area.geometry
  assert(type === 'Polygon' || type === 'MultiPolygon')
  const polygons = type === 'Polygon' ? [rings] : rings
  for (const polygon of polygons) {
    for (const [index, ring] of polygon.entries()) {
      const area = geoArea({ type: 'Polygon', coordinates: [ring] })
      assert(area > 0 && (index === 0 ? area < 2 * Math.PI : area > 2 * Math.PI), 'D3-Ringorientierung prüfen: ' + id)
    }
  }
}
assert(byId.has(null), 'Neutrale Flächen fehlen')
for (const country of countries) {
  assert(/^[A-Z]{2}$/.test(country.id) && country.name.trim() && ['AF', 'AS', 'EU', 'NA', 'SA', 'OC', 'AN'].includes(country.continent))
  assert(typeof country.countsForProgress === 'boolean' && typeof country.worldPoint === 'boolean')
  assert(coordinates(country.focus) && country.focusZoom >= 1 && country.focusZoom <= 32)
  const shape = byId.get(country.id)
  assert(shape || country.worldPoint, 'Weder Fläche noch Punkt für ' + country.id)
  // Natural Earth's exaggerated Vatican polygon is offset from its source label.
  if (shape && country.id !== 'VA') {
    const { lon, lat } = country.focus
    assert(geoContains(shape, [lon, lat]), 'Fokus außerhalb der Landfläche: ' + country.id)
  }
}

const files = await readdir(new URL(data + 'cities/', dist))
assert.deepEqual(files.sort(), [...ids].sort().map(id => id + '.json'))
let largest = { file: '', size: 0 }
const cityIds = new Set()
for (const file of files) {
  const bytes = await read(data + 'cities/' + file)
  const size = gzip(bytes)
  if (size > largest.size) largest = { file, size }
  const pack = JSON.parse(bytes)
  assert(pack.version === 1 && pack.countryId + '.json' === file && Array.isArray(pack.cities) && pack.cities.length <= 150)
  for (const { id, name, admin1, point } of pack.cities) {
    assert(/^gn:[1-9]\d*$/.test(id) && !cityIds.has(id), 'Doppelte oder ungültige Stadt-ID: ' + id)
    cityIds.add(id)
    assert([...name].length >= 1 && [...name].length <= 120 && (admin1 === null || [...admin1].length <= 30))
    assert(coordinates(point), 'Koordinaten außerhalb WGS84: ' + id)
  }
}
report('Größtes Städtepaket (' + largest.file + ')', largest.size, 24)
console.log(ids.size + ' Länder, ' + files.length + ' Städtepakete und die D3-Geometrie geprüft.')

import { gzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { countryTarget, emptyState, saveVisit } from '../src/domain/journal'
import type { CountryDefinition, SavedCity, SharePayloadV1, Visit, VisitDate } from '../src/domain/types'
import { createValidation } from '../src/domain/validation'
import { decodeShare, encodeShare, INVALID_SHARE, SHARE_DATA_LIMIT, SHARE_URL_LIMIT } from '../src/share/codec'
import { shareCountry, shareVisit } from '../src/share/snapshot'

const validation = createValidation(new Set(['DE', 'JP']))
const site = new URL('https://sl3ndrr.github.io/TerraLog/')
const japan: CountryDefinition = {
  id: 'JP', name: 'Japan', continent: 'AS', countsForProgress: true, focus: { lon: 139, lat: 35 },
  focusZoom: 10, worldPoint: false,
}
const place: SavedCity = { id: 'own:d34ce25d-6b07-4002-b834-18ee37f07bf7', countryId: 'JP', name: 'Waldhütte 🏕️', admin1: null,
  point: { lon: 139.12345, lat: 35.56789 }, marked: false }
const date: VisitDate[] = [{ precision: 'year', year: 2021 }, { precision: 'month', year: 2022, month: 3 }, { precision: 'day', year: 2024, month: 2, day: 29 }]
const visits: Visit[] = date.map((date, i) => ({
  id: '00000000-0000-4000-8000-' + String(i + 1).padStart(12, '0'),
  target: { kind: 'city', countryId: 'JP', cityId: place.id },
  date, note: 'März und Grüße 🌸\nZweite Zeile', link: 'https://album.example/bilder',
}))
const secret: Visit = { ...visits[0], id: '00000000-0000-4000-8000-000000000004', target: countryTarget('DE'), note: 'Nicht ausgewählter Besuch' }
const state = visits.reduce((journal, visit) => saveVisit(journal, visit, place), saveVisit(emptyState(), secret))
const choice = (visit: Visit) => ({ visit, note: visit.note, includeLink: true })

it('überträgt drei Datumspräzisionen, Umlaute, Emoji, Zeilenumbrüche und Links ohne lokale IDs', async () => {
  const payload = shareCountry(visits.map(choice), state, japan)
  const href = await encodeShare(payload, site, validation)
  expect(href).toMatch(/^https:\/\/sl3ndrr\.github\.io\/TerraLog\/#share=1\.[A-Za-z0-9_-]+$/)
  const restored = await decodeShare(new URL(href), validation)
  expect(restored).toEqual(payload)
  expect(restored.kind === 'country-highlight' && restored.visits).toHaveLength(3)
  for (const forbidden of [place.id, secret.id, secret.note, ...visits.map(visit => visit.id)]) {
    expect(JSON.stringify(restored)).not.toContain(forbidden)
  }
})

it('beschränkt einen Besuch auf die gewählten Inhalte und erhält die lokalen Daten', async () => {
  const payload = shareVisit({ visit: visits[0], note: '', includeLink: false }, state, japan)
  expect(payload.visit).toEqual({ place: { kind: 'city', countryId: 'JP', name: place.name, point: place.point },
    date: date[0], note: '', link: null })
  const href = await encodeShare(payload, site, validation)
  expect(await decodeShare(new URL(href), validation)).toEqual(payload)
  expect(state.visits.find(entry => entry.id === visits[0].id)).toEqual(visits[0])
})

it('teilt ein Land ohne Besuche und weist fremde oder doppelte Auswahlen zurück', async () => {
  const payload = shareCountry([], state, japan)
  expect(await decodeShare(new URL(await encodeShare(payload, site, validation)), validation)).toEqual(payload)
  expect(() => shareCountry([choice(secret)], state, japan)).toThrow('anderen Land')
  expect(() => shareCountry([choice(visits[0]), choice(visits[0])], state, japan)).toThrow('drei unterschiedliche')
  expect(() => shareCountry([...visits, secret].map(choice), state, japan)).toThrow('bis zu drei')
})

const incoming = (text: string | Uint8Array) => new URL('#share=1.' + gzipSync(text).toString('base64url'), site)

it('weist falsche Präfixe, nicht kanonisches Base64url, Felder und UTF-8 zurück', async () => {
  const valid = shareVisit(choice(visits[0]), state, japan)
  for (const link of [
    new URL('#share=2.AAAA', site), new URL('#share=1.AA==', site), new URL('#share=1.AB', site),
    new URL('#share=1.aaa%20', site), new URL('#share=1.AAAA', site),
    incoming(JSON.stringify({ ...valid, version: 2 })),
    incoming(JSON.stringify({ ...valid, visit: { ...valid.visit, id: visits[0].id } })),
    incoming(JSON.stringify({ ...valid, visit: { ...valid.visit, link: 'https://user:pass@album.example/' } })),
    incoming(Uint8Array.of(0xff, 0xff)),
    new URL('?date=2024' + incoming(JSON.stringify(valid)).hash, site),
  ]) await expect(decodeShare(link, validation)).rejects.toThrow(INVALID_SHARE)
})

it('begrenzt die komplette URL beim Senden und Empfangen und stoppt zu lange Gzip-Ausgaben', async () => {
  const invalid = new URL('#share=1.' + 'a'.repeat(SHARE_URL_LIMIT), site)
  expect(invalid.href.length).toBeGreaterThan(SHARE_URL_LIMIT)
  await expect(decodeShare(invalid, validation)).rejects.toThrow(INVALID_SHARE)
  const expansive = incoming(' '.repeat(SHARE_DATA_LIMIT + 1))
  expect(expansive.href.length).toBeLessThan(SHARE_URL_LIMIT)
  await expect(decodeShare(expansive, validation)).rejects.toThrow(INVALID_SHARE)
  let seed = 321
  const notes = Array.from({ length: 3 }, () => Array.from({ length: 4000 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return String.fromCodePoint(0x4e00 + (seed >>> 16) % 12000)
  }).join(''))
  const bulky = shareCountry(visits.map((visit, i) => ({ ...choice(visit), note: notes[i] })), state, japan)
  await expect(encodeShare(bulky, site, validation)).rejects.toThrow('zu lang')
  const stored: SharePayloadV1 = shareCountry([], state, japan)
  const clean = await encodeShare(stored, new URL('?local=yes#old', site), validation)
  expect(new URL(clean).search).toBe('')
})

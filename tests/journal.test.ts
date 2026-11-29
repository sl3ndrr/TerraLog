import { describe, expect, it } from 'vitest'
import countriesData from '../data/country-registry.json'
import { countryTarget, emptyState, formatDate, markCity, progress, rememberCity, removeVisit, saveVisit, sortVisits, updateCountry, visitedPlaces } from '../src/domain/journal'
import { catalogSchema, createValidation, validatedHttps, visitDateSchema, STATE_LIMIT, utf8Size } from '../src/domain/validation'
import type { AppStateV1, SavedCity, Visit } from '../src/domain/types'

const countries = catalogSchema.parse(countriesData)
const validation = createValidation(new Set(countries.map(country => country.id)))
const berlin: SavedCity = { id: 'gn:2950159', countryId: 'DE', name: 'Berlin', admin1: '16', point: { lat: 52.52437, lon: 13.41053 }, marked: false }
const target = { kind: 'city', countryId: 'DE', cityId: berlin.id } as const
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const year = { precision: 'year', year: 2024 } as const
const month = { precision: 'month', year: 2024, month: 3 } as const
const day = { precision: 'day', year: 2024, month: 2, day: 29 } as const
const visit = (n: number, date = day): Visit => ({ id: id(n), date, target, note: 'Berlin', link: null })

describe('Kalender und Datenvertrag', () => {
  it('zeigt Jahr, Monat und Schalttag ohne Zeitzonenumrechnung', () => {
    for (const date of [year, month, day]) expect(visitDateSchema.parse(date)).toEqual(date)
    expect([year, month, day].map(formatDate)).toEqual(['2024', 'März 2024', '29.02.2024'])
  })

  it('weist falsche Tage, Präzisionsfelder und Jahre zurück', () => {
    for (const date of [
      { ...day, year: 2023 }, { ...day, year: 1900 }, { ...day, month: 4, day: 31 },
      { ...year, day: 1 }, { ...month, day: null }, { ...year, year: 0 }, { ...year, year: 10_000 },
    ]) expect(visitDateSchema.safeParse(date).success).toBe(false)
    expect(visitDateSchema.safeParse({ ...day, year: 2000 }).success).toBe(true)
  })

  it('sortiert fehlende Datumsteile als 0 und Gleichstände nach ID', () => {
    const visits: Visit[] = [visit(5), { ...visit(2), date: year }, visit(1), { ...visit(4), date: month }]
    expect(sortVisits(visits).map(visit => visit.id)).toEqual([id(4), id(1), id(5), id(2)])
  })

  it('validiert URLs und Unicode-Codepunkte', () => {
    for (const link of ['http://a.example', '//a.example', 'https:example.org', 'https://name:secret@a.example',
      'https://a.example/\nhttps://b.example', 'https://a.example/' + 'a'.repeat(2048),
      'javascript:alert(1)']) expect(validatedHttps(link)).toBeNull()
    expect(validatedHttps('https://a.example/%F0%9F%8C%8D')?.hostname).toBe('a.example')
    const withNote = (note: string) => saveVisit(emptyState(), { ...visit(1), note }, berlin)
    expect(validation.state.safeParse(withNote('🧳'.repeat(4000))).success).toBe(true)
    expect(validation.state.safeParse(withNote('🧳'.repeat(4001))).success).toBe(false)
  })

  it('prüft Schlüssel, Ortzuordnung, Koordinaten und die Zustandshöchstgröße', () => {
    const value = saveVisit(emptyState(), visit(1), berlin)
    for (const invalid of [
      { ...value, visits: [visit(1), visit(1)] },
      { ...value, cities: [] },
      { ...value, cities: [{ ...berlin, countryId: 'JP' }] },
      { ...value, cities: [{ ...berlin, id: 'gn:01' }] },
      { ...value, cities: [{ ...berlin, point: { lat: Infinity, lon: 1 } }] },
      { ...value, cities: [{ ...berlin, id: 'own:' + id(1), admin1: '16' }] },
      { ...value, visits: [{ ...visit(1), localOnly: true }] },
      { ...value, unknown: null },
    ]) expect(validation.state.safeParse(invalid).success).toBe(false)
    const large = { ...value, visits: Array.from({ length: 540 }, (_, i) => ({ ...visit(i), note: '🧳'.repeat(4000) })) }
    expect(utf8Size(JSON.stringify(large))).toBeGreaterThan(STATE_LIMIT)
    expect(validation.state.safeParse(large).success).toBe(false)
  })
})

describe('Besuchsstatus', () => {
  it('zählt Deutschland trotz zweier Besuche einmal und bewahrt Daten bei ausgeschaltetem Stadtmodus', () => {
    let state = updateCountry(emptyState(), 'DE', { marked: true, cityMode: true })
    state = saveVisit(state, visit(1), berlin)
    state = saveVisit(state, visit(2), berlin)
    expect(validation.state.parse(state).visits).toHaveLength(2)
    expect(progress(countries, visitedPlaces(state).countries).world).toEqual({ marked: 1, total: 195, percent: 1 })
    state = updateCountry(state, 'DE', { cityMode: false, marked: false })
    expect(state.cities).toEqual([berlin])
    expect(state.visits).toHaveLength(2)
    expect(visitedPlaces(state).cities.has(berlin.id)).toBe(true)
    expect(progress(countries, visitedPlaces(state).countries).world.marked).toBe(1)
    state = removeVisit(removeVisit(state, id(1)), id(2))
    expect(progress(countries, visitedPlaces(state).countries).world).toEqual({ marked: 0, total: 195, percent: 0 })
  })

  it('erhält beim Bearbeiten und erneuter Katalogübernahme die gespeicherten Ortsdaten', () => {
    const state = saveVisit(saveVisit(emptyState(), visit(1), berlin), visit(2), { ...berlin, name: 'Umbenannt' })
    const edited = saveVisit(state, { ...visit(1), note: 'Nur der erste Besuch' })
    expect(edited.cities).toEqual([berlin])
    expect(edited.visits.map(entry => entry.note)).toEqual(['Nur der erste Besuch', 'Berlin'])
  })

  it('zählt Landesbesuche und Stadtmarken unabhängig von unbesuchten Entwürfen und weiteren Gebieten', () => {
    const draft: AppStateV1 = rememberCity(emptyState(), berlin)
    expect(visitedPlaces(draft).countries.size).toBe(0)
    const marked = markCity(draft, berlin, true)
    expect(visitedPlaces(marked).countries.has('DE')).toBe(true)
    const countryVisit = saveVisit(markCity(marked, berlin, false), { ...visit(1), target: countryTarget('DE') })
    const abroad = updateCountry(countryVisit, 'TW', { marked: true })
    const visited = visitedPlaces(abroad)
    expect(visited.countries).toEqual(new Set(['DE', 'TW']))
    const summary = progress(countries, visited.countries)
    expect(summary.world.marked).toBe(1)
    expect(summary.continents.find(entry => entry.id === 'AN')?.percent).toBeNull()
  })
})

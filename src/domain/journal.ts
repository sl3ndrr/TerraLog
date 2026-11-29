import type { AppStateV1, Continent, CountryDefinition, CountryId, CountryTracking, SavedCity, Target, Visit, VisitDate } from './types'

export const emptyState = (): AppStateV1 => ({ version: 1, theme: 'system', countries: [], cities: [], visits: [] })
export const countryTarget = (countryId: CountryId): Target => ({ kind: 'country', countryId })
export const cityTarget = (city: SavedCity): Target => ({ kind: 'city', countryId: city.countryId, cityId: city.id })
export const targetKey = (target: Target) => target.kind === 'city' ? target.cityId : target.countryId

export function sameTarget(a: Target, b: Target) {
  return a.countryId === b.countryId && a.kind === b.kind && targetKey(a) === targetKey(b)
}

export function replaceBy<T>(items: T[], value: T, key: (item: T) => string) {
  const match = key(value)
  const index = items.findIndex(item => key(item) === match)
  return index < 0 ? [...items, value] : items.map((item, i) => i === index ? value : item)
}

export function tracking(state: AppStateV1, countryId: CountryId): CountryTracking {
  return state.countries.find(entry => entry.countryId === countryId) ?? { countryId, cityMode: false, marked: false }
}

export function updateCountry(state: AppStateV1, countryId: CountryId, change: Partial<Pick<CountryTracking, 'cityMode' | 'marked'>>) {
  const country = { ...tracking(state, countryId), ...change }
  return { ...state, countries: replaceBy(state.countries, country, entry => entry.countryId) }
}

function rememberCountry(state: AppStateV1, countryId: CountryId) {
  return state.countries.some(entry => entry.countryId === countryId) ? state : updateCountry(state, countryId, {})
}

export function rememberCity(state: AppStateV1, city: SavedCity) {
  const next = rememberCountry(state, city.countryId)
  if (next.cities.some(entry => entry.id === city.id)) return next
  return { ...next, cities: [...next.cities, city] }
}

export function markCity(state: AppStateV1, city: SavedCity, marked: boolean) {
  const next = rememberCity(state, city)
  const existing = next.cities.find(entry => entry.id === city.id)!
  return { ...next, cities: replaceBy(next.cities, { ...existing, marked }, entry => entry.id) }
}

export function saveVisit(state: AppStateV1, visit: Visit, city?: SavedCity): AppStateV1 {
  const next = city ? rememberCity(state, city) : rememberCountry(state, visit.target.countryId)
  return { ...next, visits: replaceBy(next.visits, visit, entry => entry.id) }
}

export function removeVisit(state: AppStateV1, id: Visit['id']): AppStateV1 {
  return { ...state, visits: state.visits.filter(entry => entry.id !== id) }
}

export function visitedPlaces(state: AppStateV1) {
  const countries = new Set(state.countries.filter(entry => entry.marked).map(entry => entry.countryId))
  const cities = new Set(state.cities.filter(entry => entry.marked).map(entry => entry.id))
  for (const visit of state.visits) {
    countries.add(visit.target.countryId)
    if (visit.target.kind === 'city') cities.add(visit.target.cityId)
  }
  for (const city of state.cities) {
    if (cities.has(city.id)) countries.add(city.countryId)
  }
  return { countries, cities }
}

export function sortVisits(visits: Visit[]) {
  return [...visits].sort((a, b) => {
    const date = (value: VisitDate) => value.year * 10_000
      + (value.precision === 'year' ? 0 : value.month) * 100
      + (value.precision === 'day' ? value.day : 0)
    return date(b.date) - date(a.date) || (a.id < b.id ? -1 : Number(a.id > b.id))
  })
}

export const visitsFor = (state: AppStateV1, target: Target) =>
  sortVisits(state.visits.filter(visit => sameTarget(visit.target, target)))

export function progress(countries: CountryDefinition[], visited: ReadonlySet<CountryId>) {
  const continents: Continent[] = ['AF', 'AS', 'EU', 'NA', 'SA', 'OC', 'AN']
  const counted = countries.filter(country => country.countsForProgress)
  function summarize(group: CountryDefinition[]) {
    const marked = group.filter(entry => visited.has(entry.id)).length
    return { marked, total: group.length, percent: group.length ? Math.round(100 * marked / group.length) : null }
  }
  return {
    world: summarize(counted),
    continents: continents.map(id => ({ id, ...summarize(counted.filter(country => country.continent === id)) })),
  }
}

const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
export function formatDate(date: VisitDate) {
  const year = String(date.year).padStart(4, '0')
  if (date.precision === 'year') return year
  if (date.precision === 'month') return `${months[date.month - 1]} ${year}`
  return `${String(date.day).padStart(2, '0')}.${String(date.month).padStart(2, '0')}.${year}`
}

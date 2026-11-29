export type CountryId = string
export type UUID = string
export type CityId = `gn:${number}` | `own:${string}`
export type Continent = 'AF' | 'AS' | 'EU' | 'NA' | 'SA' | 'OC' | 'AN'
export type Theme = 'system' | 'light' | 'dark'

export interface Coordinates {
  lon: number
  lat: number
}
export interface CountryDefinition {
  id: CountryId
  name: string
  continent: Continent
  countsForProgress: boolean
  focus: Coordinates
  focusZoom: number
  worldPoint: boolean
}
export interface CatalogCity {
  id: `gn:${number}`
  name: string
  admin1: string | null
  point: Coordinates
}
export interface CityPackV1 {
  version: 1
  countryId: CountryId
  cities: CatalogCity[]
}

export type VisitDate =
  | { precision: 'year'; year: number }
  | { precision: 'month'; year: number; month: number }
  | { precision: 'day'; year: number; month: number; day: number }
export interface CountryTarget {
  kind: 'country'
  countryId: CountryId
}
export interface CityTarget {
  kind: 'city'
  countryId: CountryId
  cityId: CityId
}
export type Target = CountryTarget | CityTarget
export interface CountryTracking {
  countryId: CountryId
  cityMode: boolean
  marked: boolean
}
export interface SavedCity {
  id: CityId
  countryId: CountryId
  name: string
  admin1: string | null
  point: Coordinates
  marked: boolean
}
export interface Visit {
  id: UUID
  target: Target
  date: VisitDate
  note: string
  link: string | null
}
export interface AppStateV1 {
  version: 1
  theme: Theme
  countries: CountryTracking[]
  cities: SavedCity[]
  visits: Visit[]
}
export interface StoredStateV1 {
  revision: number
  state: AppStateV1
}
export interface BackupV1 {
  format: 'terralog-backup'
  version: 1
  exportedAt: string
  state: AppStateV1
}

export interface SharedCountryV1 {
  kind: 'country'
  countryId: CountryId
  name: string
  point: Coordinates
}
export interface SharedCityV1 {
  kind: 'city'
  countryId: CountryId
  name: string
  point: Coordinates
}
export type SharedPlaceV1 = SharedCountryV1 | SharedCityV1
export interface SharedVisitV1 {
  place: SharedPlaceV1
  date: VisitDate
  note: string
  link: string | null
}
export interface VisitShareV1 {
  version: 1
  kind: 'visit'
  visit: SharedVisitV1
}
export interface CountryHighlightV1 {
  version: 1
  kind: 'country-highlight'
  country: SharedCountryV1
  visits: SharedVisitV1[]
}
export type SharePayloadV1 = VisitShareV1 | CountryHighlightV1
export type SessionView =
  | { mode: 'journal'; selected: Target | null }
  | { mode: 'share'; payload: SharePayloadV1 }
  | { mode: 'invalid-share'; message: string }

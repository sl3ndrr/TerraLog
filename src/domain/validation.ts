import { z } from 'zod'
import type { CityId, Coordinates } from './types'

export const STATE_LIMIT = 8 * 1024 * 1024
export const BACKUP_LIMIT = 10 * 1024 * 1024
const encoder = new TextEncoder()
export const utf8Size = (text: string) => encoder.encode(text).byteLength

function textLength(min: number, max: number, field: string) {
  return z.string().refine(value => {
    let length = 0
    for (const _point of value) {
      if (++length > max) return false
    }
    return length >= min && (!min || value.trim().length > 0)
  }, min ? `${field} muss ${min} bis ${max} Zeichen enthalten.` : `${field} darf höchstens ${max} Zeichen enthalten.`)
}

export const nameSchema = textLength(1, 120, 'Name')
const admin1Schema = textLength(0, 30, 'Region').nullable()
const noteSchema = textLength(0, 4000, 'Notiz')
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const uuidSchema = z.string().regex(uuidPattern, 'UUIDv4 in Kleinbuchstaben erwartet.')
const geonamesId = z.custom<`gn:${number}`>(id =>
  typeof id === 'string' && /^gn:[1-9]\d*$/.test(id), 'Ungültige GeoNames-ID.')
const cityIdSchema = z.custom<CityId>(id =>
  typeof id === 'string' && (/^gn:[1-9]\d*$/.test(id) || (id.startsWith('own:') && uuidPattern.test(id.slice(4)))),
'Ungültige Stadt-ID.')

export const pointSchema = z.strictObject({
  lon: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
})
export function roundCoordinates(point: Coordinates): Coordinates {
  return { lon: Number(point.lon.toFixed(5)), lat: Number(point.lat.toFixed(5)) }
}
const continentSchema = z.enum(['AF', 'AS', 'EU', 'NA', 'SA', 'OC', 'AN'])
const themeSchema = z.enum(['system', 'light', 'dark'])
const codeSchema = z.string().regex(/^[A-Z]{2}$/, 'Ländercode erwartet.')
export const catalogSchema = z.array(z.strictObject({
  id: codeSchema,
  name: nameSchema,
  continent: continentSchema,
  countsForProgress: z.boolean(),
  focus: pointSchema,
  focusZoom: z.number().min(1).max(32),
  worldPoint: z.boolean(),
})).length(250).refine(countries => new Set(countries.map(country => country.id)).size === 250
  && countries.filter(country => country.countsForProgress).length === 195, 'Ungültige Katalog-Zählgruppe.')
export const catalogCitySchema = z.strictObject({
  id: geonamesId,
  name: nameSchema,
  admin1: admin1Schema,
  point: pointSchema,
})

const year = z.int().min(1).max(9999)
const month = z.int().min(1).max(12)
const day = z.int().min(1).max(31)
function daysInMonth(year: number, month: number) {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}
export const visitDateSchema = z.discriminatedUnion('precision', [
  z.strictObject({ precision: z.literal('year'), year }),
  z.strictObject({ precision: z.literal('month'), year, month }),
  z.strictObject({ precision: z.literal('day'), year, month, day }),
]).refine(date => date.precision !== 'day' || date.day <= daysInMonth(date.year, date.month), {
  message: 'Kalendertag existiert nicht.', path: ['day'],
})

export function validatedHttps(value: string): URL | null {
  if (value.length > 2048 || !/^https:\/\//i.test(value) || /[\u0000-\u0020\u007f\\]/u.test(value)) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}
export const linkSchema = z.string()
  .refine(value => validatedHttps(value) !== null, 'Eine vollständige HTTPS-Adresse ohne Zugangsdaten und mit höchstens 2.048 Zeichen eingeben.')
  .nullable()
export const visitFields = z.strictObject({ date: visitDateSchema, note: noteSchema, link: linkSchema })

export function createValidation(ids: ReadonlySet<string>) {
  const countryId = codeSchema.refine(id => ids.has(id), 'Land fehlt im V1-Katalog.')
  const target = z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('country'), countryId }),
    z.strictObject({ kind: z.literal('city'), countryId, cityId: cityIdSchema }),
  ])
  const city = z.strictObject({
    id: cityIdSchema, countryId, name: nameSchema, admin1: admin1Schema, point: pointSchema, marked: z.boolean(),
  }).refine(value => !value.id.startsWith('own:') || value.admin1 === null, {
    message: 'Eigene Orte verwenden keine Region.', path: ['admin1'],
  })
  const visit = visitFields.safeExtend({ id: uuidSchema, target })
  const state = z.strictObject({
    version: z.literal(1),
    theme: themeSchema,
    countries: z.array(z.strictObject({ countryId, cityMode: z.boolean(), marked: z.boolean() })),
    cities: z.array(city),
    visits: z.array(visit),
  }).superRefine((value, context) => {
    function unique(key: string, values: string[], field: string) {
      const found = new Set()
      values.forEach((id, index) => {
        if (found.has(id)) context.addIssue({ code: 'custom', path: [key, index, field], message: 'Doppelte ID.' })
        found.add(id)
      })
    }
    unique('countries', value.countries.map(entry => entry.countryId), 'countryId')
    unique('cities', value.cities.map(entry => entry.id), 'id')
    unique('visits', value.visits.map(entry => entry.id), 'id')
    const cities = new Map(value.cities.map(entry => [entry.id, entry.countryId]))
    value.visits.forEach(({ target }, index) => {
      if (target.kind === 'city' && cities.get(target.cityId) !== target.countryId) {
        context.addIssue({ code: 'custom', path: ['visits', index, 'target', 'cityId'], message: 'Stadt fehlt oder gehört zu einem anderen Land.' })
      }
    })
    if (utf8Size(JSON.stringify(value)) > STATE_LIMIT) {
      context.addIssue({ code: 'custom', message: 'Das Reisebuch überschreitet 8 MiB.' })
    }
  })
  const stored = z.strictObject({ revision: z.int().nonnegative(), state })
  const cityPack = z.strictObject({ version: z.literal(1), countryId, cities: z.array(catalogCitySchema).max(150) })
    .refine(pack => new Set(pack.cities.map(entry => entry.id)).size === pack.cities.length, { message: 'Doppelte Stadt-ID.', path: ['cities'] })
  const exportedAt = z.string().refine(value => {
    const date = new Date(value)
    return Number.isFinite(date.getTime()) && date.toISOString() === value
  }, 'UTC-Zeitstempel im ISO-Format erwartet.')
  const backup = z.strictObject({ format: z.literal('terralog-backup'), version: z.literal(1), exportedAt, state })
  const sharedCountry = z.strictObject({ kind: z.literal('country'), countryId, name: nameSchema, point: pointSchema })
  const sharedCity = z.strictObject({ kind: z.literal('city'), countryId, name: nameSchema, point: pointSchema })
  const sharedVisit = visitFields.safeExtend({ place: z.discriminatedUnion('kind', [sharedCountry, sharedCity]) })
  const share = z.discriminatedUnion('kind', [
    z.strictObject({ version: z.literal(1), kind: z.literal('visit'), visit: sharedVisit }),
    z.strictObject({ version: z.literal(1), kind: z.literal('country-highlight'), country: sharedCountry, visits: z.array(sharedVisit).max(3) }),
  ]).superRefine((value, context) => {
    if (value.kind === 'country-highlight') value.visits.forEach(({ place }, index) => {
      if (place.countryId !== value.country.countryId) {
        context.addIssue({ code: 'custom', path: ['visits', index, 'place', 'countryId'], message: 'Besuch gehört zu einem anderen Land.' })
      }
    })
  })
  return { state, stored, cityPack, backup, share }
}
export type Validation = ReturnType<typeof createValidation>

export function validationMessage(error: z.ZodError) {
  const issue = error.issues[0]
  if (!issue) return 'Ungültige Daten.'
  const path = issue.path.map((part, index) => typeof part === 'number' ? `[${part}]` : `${index ? '.' : ''}${String(part)}`).join('')
  const details = issue.code === 'unrecognized_keys'
    ? `Unbekannte Felder (${issue.keys.join(', ')}).`
    : issue.code === 'invalid_value' ? 'Unzulässiger Wert oder nicht unterstützte Version.' : issue.message
  return path ? `${path} – ${details}` : details
}

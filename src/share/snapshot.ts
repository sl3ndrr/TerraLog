import type {
  AppStateV1, CountryDefinition, CountryHighlightV1, SharedCountryV1, SharedPlaceV1, SharedVisitV1, Visit, VisitShareV1,
} from '../domain/types'

export interface ShareChoice {
  visit: Visit
  note: string
  includeLink: boolean
}

export function sharedCountry(country: CountryDefinition): SharedCountryV1 {
  return { kind: 'country', countryId: country.id, name: country.name, point: country.focus }
}

function visitSnapshot(choice: ShareChoice, state: AppStateV1, country: CountryDefinition): SharedVisitV1 {
  const { target, date, link } = choice.visit
  if (target.countryId !== country.id) throw new Error('Der Besuch gehört zu einem anderen Land.')
  let place: SharedPlaceV1
  if (target.kind === 'country') {
    place = sharedCountry(country)
  } else {
    const city = state.cities.find(entry => entry.id === target.cityId && entry.countryId === country.id)
    if (!city) throw new Error('Der Ort ist im Reisebuch nicht mehr vorhanden.')
    place = { kind: 'city', countryId: city.countryId, name: city.name, point: city.point }
  }
  return { place, date, note: choice.note, link: choice.includeLink ? link : null }
}

export function shareVisit(choice: ShareChoice, state: AppStateV1, country: CountryDefinition): VisitShareV1 {
  return { version: 1, kind: 'visit', visit: visitSnapshot(choice, state, country) }
}

export function shareCountry(choices: ShareChoice[], state: AppStateV1, country: CountryDefinition): CountryHighlightV1 {
  if (choices.length > 3 || new Set(choices.map(choice => choice.visit.id)).size !== choices.length) {
    throw new Error('Wähle bis zu drei unterschiedliche Besuche.')
  }
  return { version: 1, kind: 'country-highlight', country: sharedCountry(country), visits: choices.map(choice => visitSnapshot(choice, state, country)) }
}

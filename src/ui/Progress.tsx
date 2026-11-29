import { progress } from '../domain/journal'
import type { Continent, CountryDefinition, CountryId } from '../domain/types'

const names: Record<Continent, string> = {
  AF: 'Afrika', AS: 'Asien', EU: 'Europa', NA: 'Nordamerika', SA: 'Südamerika', OC: 'Ozeanien', AN: 'Antarktika',
}
export function Progress({ countries, visited }: { countries: CountryDefinition[]; visited: ReadonlySet<CountryId> }) {
  const values = progress(countries, visited)
  return (
    <details className="progress">
      <summary title="Kontinent-Fortschritt und Zählweise">
        <span>Weltweit</span>
        <strong data-testid="world-count">{values.world.marked} / {values.world.total}</strong>
        <span className="progress-percent">{values.world.percent} %</span>
      </summary>
      <div className="progress-content">
        <h2>Kontinent-Fortschritt</h2>
        <ul>
          {values.continents.map(row => <li key={row.id}>
            <span>{names[row.id]}</span>
            <strong>{row.percent === null ? 'keine gezählten Staaten' : row.marked + ' / ' + row.total + ' · ' + row.percent + ' %'}</strong>
          </li>)}
        </ul>
        <p>Gezählt werden die 193 UN-Mitglieder, der Heilige Stuhl und Palästina. Die übrigen Reiseziele lassen sich unabhängig davon erfassen.</p>
      </div>
    </details>
  )
}

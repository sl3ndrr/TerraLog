import { progress } from '../domain/journal'
import type { Continent, CountryDefinition, CountryId } from '../domain/types'

const names: Record<Continent, string> = {
  AF: 'Afrika', AS: 'Asien', EU: 'Europa', NA: 'Nordamerika', SA: 'Südamerika', OC: 'Ozeanien', AN: 'Antarktika',
}
const ringRadius = 8
const ringCircumference = 2 * Math.PI * ringRadius

export function Progress({ countries, visited }: { countries: CountryDefinition[]; visited: ReadonlySet<CountryId> }) {
  const values = progress(countries, visited)
  const percent = values.world.percent ?? 0
  const dashOffset = ringCircumference * (1 - percent / 100)

  return (
    <details className="progress">
      <summary title="Kontinent-Fortschritt und Zählweise">
        <svg className="progress-ring" viewBox="0 0 22 22" aria-hidden="true">
          <circle className="progress-ring-track" cx="11" cy="11" r={ringRadius} />
          <circle className="progress-ring-fill" cx="11" cy="11" r={ringRadius}
            strokeDasharray={ringCircumference} strokeDashoffset={dashOffset} />
        </svg>
        <span>Weltweit</span>
        <strong data-testid="world-count">{values.world.marked} / {values.world.total}</strong>
        <span className="progress-percent">{values.world.percent} %</span>
      </summary>
      <div className="progress-content">
        <h2>Kontinent-Fortschritt</h2>
        <ul>
          {values.continents.map(row => <li key={row.id}>
            <div className="progress-row-head">
              <span>{names[row.id]}</span>
              <strong>{row.percent === null ? 'keine gezählten Staaten' : row.marked + ' / ' + row.total + ' · ' + row.percent + ' %'}</strong>
            </div>
            {row.percent !== null && <div className="progress-bar" aria-hidden="true">
              <div className="progress-bar-fill" style={{ width: row.percent + '%' }} />
            </div>}
          </li>)}
        </ul>
        <p>Gezählt werden die 193 UN-Mitglieder, der Heilige Stuhl und Palästina. Die übrigen Reiseziele lassen sich unabhängig davon erfassen.</p>
      </div>
    </details>
  )
}

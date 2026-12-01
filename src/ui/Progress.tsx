import { memo, useId, useMemo } from 'react'
import type { CSSProperties } from 'react'
import { progress } from '../domain/journal'
import type { Continent, CountryDefinition, CountryId } from '../domain/types'

const names: Record<Continent, string> = {
  AF: 'Afrika', AS: 'Asien', EU: 'Europa', NA: 'Nordamerika', SA: 'Südamerika', OC: 'Ozeanien', AN: 'Antarktika',
}
function Digits({ value }: { value: number }) {
  return <span className="progress-digits" aria-hidden="true">
    {String(value).split('').map((digit, index) =>
      <span className="progress-digit" key={index} style={{ '--digit': Number(digit) } as CSSProperties} />)}
  </span>
}

export const Progress = memo(function Progress({ countries, visited }: {
  countries: CountryDefinition[]; visited: ReadonlySet<CountryId>
}) {
  const values = useMemo(() => progress(countries, visited), [countries, visited])
  const id = useId()
  const percent = values.world.percent ?? 0

  return (
    <details className="progress">
      <summary title="Kontinent-Fortschritt und Zählweise">
        <svg className="progress-ring" viewBox="0 0 22 22" aria-hidden="true">
          <defs>
            <clipPath id={id + '-right'}><rect x="11" width="11" height="22" /></clipPath>
            <clipPath id={id + '-left'}><rect width="11" height="22" /></clipPath>
          </defs>
          <circle className="progress-ring-track" cx="11" cy="11" r="8" />
          <g clipPath={'url(#' + id + '-right)'}>
            <path className="progress-ring-fill" d="M11 3 A8 8 0 0 1 11 19"
              style={{ transform: 'rotate(' + (Math.min(percent, 50) * 3.6 - 180) + 'deg)' }} />
          </g>
          <g clipPath={'url(#' + id + '-left)'}>
            <path className="progress-ring-fill" d="M11 19 A8 8 0 0 1 11 3"
              style={{ transform: 'rotate(' + (Math.max(percent - 50, 0) * 3.6 - 180) + 'deg)' }} />
          </g>
        </svg>
        <span className="progress-label">Weltweit</span>
        <span className="sr-only" data-testid="world-count">{values.world.marked} / {values.world.total}</span>
        <strong className="progress-count" aria-hidden="true"><Digits value={values.world.marked} /> / {values.world.total}</strong>
        <span className="sr-only">{percent} %</span>
        <span className="progress-percent" aria-hidden="true"><Digits value={percent} /> %</span>
      </summary>
      <div className="progress-content">
        <h2>Kontinent-Fortschritt</h2>
        <ul>
          {values.continents.map(row => <li key={row.id}>
            <div className="progress-row-head">
              <span>{names[row.id]}</span>
              {row.percent === null ? <strong>keine gezählten Staaten</strong> : <>
                <span className="sr-only">{row.marked} / {row.total} · {row.percent} %</span>
                <strong aria-hidden="true"><Digits value={row.marked} /> / {row.total} · <Digits value={row.percent} /> %</strong>
              </>}
            </div>
            {row.percent !== null && <div className="progress-bar" aria-hidden="true">
              <div className="progress-bar-fill" style={{ transform: 'scaleX(' + row.percent / 100 + ')' }} />
            </div>}
          </li>)}
        </ul>
        <p>Gezählt werden die 193 UN-Mitglieder, der Heilige Stuhl und Palästina. Die übrigen Reiseziele lassen sich unabhängig davon erfassen.</p>
      </div>
    </details>
  )
})

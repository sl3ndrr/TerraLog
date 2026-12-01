import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { compareBackup, makeBackup, readBackup } from '../data/backup'
import type { FieldDifference, ImportMode } from '../data/backup'
import { journalError } from '../data/storage'
import type { Commit } from '../data/useJournal'
import { formatDate } from '../domain/journal'
import type { BackupV1, Coordinates, StoredStateV1, Theme, VisitDate } from '../domain/types'
import type { Validation } from '../domain/validation'
import { Dialog } from './Dialog'
import { downloadJson } from './files'

const labels: Record<string, string> = {
  marked: 'Markierung', cityMode: 'Stadtmodus', name: 'Name', admin1: 'Region', point: 'Koordinaten',
  countryId: 'Land', target: 'Ziel', date: 'Datum', note: 'Notiz', link: 'Link', theme: 'Farbschema',
}
const themes: Record<string, string> = { system: 'System', light: 'Hell', dark: 'Dunkel' }

function shownValue(field: string, value: unknown): string {
  if (value === null || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Ja' : 'Nein'
  if (field === 'date') return formatDate(value as VisitDate)
  if (field === 'point') {
    const { lat, lon } = value as Coordinates
    return lat + '°, ' + lon + '°'
  }
  if (field === 'theme') return themes[String(value)]
  return typeof value === 'string' ? value : JSON.stringify(value)
}

function Difference({ field, local, file, winner }: FieldDifference) {
  return <div className="field-difference">
    <dt>{labels[field] ?? field} <strong>{winner === 'Identitätskonflikt' ? winner : 'Übernahme: ' + winner}</strong></dt>
    <dd><span>Lokal</span> {shownValue(field, local)}</dd>
    <dd><span>Datei</span> {shownValue(field, file)}</dd>
  </div>
}

interface Props {
  snapshot?: StoredStateV1
  validation: Validation
  commit: Commit
  writable: boolean
  onClose: () => void
  theme: Theme
  onThemeChange: (theme: Theme) => void
}
export function BackupPanel({ snapshot, validation, commit, writable, onClose, theme, onThemeChange }: Props) {
  const [mode, setMode] = useState<ImportMode>('merge')
  const [staged, setStaged] = useState<{ file: BackupV1; base: StoredStateV1 }>()
  const [confirmed, setConfirmed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [visibleChanges, setVisibleChanges] = useState(25)
  const sequence = useRef(0)
  const resultStatus = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => { if (status) resultStatus.current?.focus() }, [status])
  const comparison = useMemo(() => staged && compareBackup(
    { ...staged.base.state, theme }, staged.file.state, mode, validation,
  ), [staged, mode, theme, validation])
  const stale = !!staged && staged.base.revision !== snapshot?.revision

  function exportCurrent() {
    if (!snapshot) return
    const { filename, text } = makeBackup({ ...snapshot.state, theme })
    downloadJson(filename, text)
  }

  async function stage(file: File) {
    const step = ++sequence.current
    setStatus('')
    setError('')
    setStaged(undefined)
    setMode('merge')
    setConfirmed(false)
    setVisibleChanges(25)
    setLoading(true)
    try {
      const checked = await readBackup(file, validation)
      if (step !== sequence.current) return
      if (!snapshot) throw new Error('Der lokale Stand ist für den Vergleich gerade nicht lesbar.')
      setStaged({ file: checked, base: snapshot })
    } catch (error) {
      if (step === sequence.current) setError(journalError(error))
    } finally {
      if (step === sequence.current) setLoading(false)
    }
  }

  async function apply() {
    if (!writable || !staged || !comparison?.next || stale || (mode === 'replace' && !confirmed)) return
    const next = comparison.next
    setBusy(true)
    setError('')
    try {
      await commit(current => mode === 'replace' ? next : { ...next, theme: current.theme }, staged.base.revision)
      if (mode === 'replace') onThemeChange(next.theme)
      setStaged(undefined)
      setStatus('Datensicherung übernommen.')
    } catch (error) {
      setError(journalError(error))
      setConfirmed(false)
    } finally {
      setBusy(false)
    }
  }

  return <Dialog title="Datensicherung" onClose={onClose} locked={busy}>
    <div className="dialog-card">
      <h3>Reisebuch sichern</h3>
      <p>Speichert alle besuchten Länder, Städte und Tagebucheinträge lokal als JSON-Datei.</p>
      <div><button type="button" className="primary" onClick={exportCurrent} disabled={!snapshot}>Backup exportieren</button></div>
    </div>
    <section className="backup-import">
      <h3>Backup wiederherstellen</h3>
      <label htmlFor="terralog-backup-file">JSON-Backup auswählen</label>
      <input id="terralog-backup-file" type="file" accept=".json,application/json" disabled={busy || !writable}
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void stage(file)
        }} />
      {loading && <p role="status" className="muted">Backup wird geprüft …</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {status && <p ref={resultStatus} tabIndex={-1} role="status" className="status-banner">{status}</p>}
      {staged && comparison && <>
        <fieldset disabled={busy} className="import-modes">
          <legend>Importmodus</legend>
          <label><input type="radio" name="backup-mode" checked={mode === 'merge'}
            onChange={() => { setMode('merge'); setConfirmed(false) }} />Zusammenführen</label>
          <label><input type="radio" name="backup-mode" checked={mode === 'replace'}
            onChange={() => { setMode('replace'); setConfirmed(false) }} />Überschreiben</label>
        </fieldset>
        <div className="comparison-table">
          <table aria-label="Importvorschau">
            <thead><tr><th>Einträge</th><th>Neu</th><th>Gleich</th><th>Abweichend</th>{mode === 'replace' && <th>Entfallen</th>}</tr></thead>
            <tbody>{comparison.counts.map(row => <tr key={row.group}>
              <th scope="row">{row.group}</th><td>{row.added}</td><td>{row.matching}</td><td>{row.changed}</td>
              {mode === 'replace' && <td>{row.removed}</td>}
            </tr>)}</tbody>
          </table>
        </div>
        {comparison.themeChange && <dl className="comparison-fields"><Difference {...comparison.themeChange} /></dl>}
        {comparison.differences.length > 0 && <details className="comparison-details">
          <summary>Abweichende Einträge anzeigen</summary>
          {comparison.differences.slice(0, visibleChanges).map(row => <section key={row.group + row.id}>
            <h4>{row.group} · {row.id}</h4>
            <dl>{row.fields.map(field => <Difference key={field.field} {...field} />)}</dl>
          </section>)}
          {visibleChanges < comparison.differences.length && <button type="button" className="secondary"
            onClick={() => setVisibleChanges(count => count + 25)}>Weitere Unterschiede</button>}
        </details>}
        {comparison.error && <p className="form-error" role="alert">{comparison.error}</p>}
        {stale && <div className="inline-notice">
          <p role="alert">Der lokale Stand wurde geändert. Vergleiche die Datei erneut.</p>
          <button type="button" className="secondary" disabled={!snapshot} onClick={() => {
            if (!snapshot) return
            setStaged({ ...staged, base: snapshot })
            setConfirmed(false)
            setError('')
          }}>Neu vergleichen</button>
        </div>}
        {mode === 'replace' && <label className="checkbox-row">
          <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          Vorhandenes Reisebuch durch die Datei ersetzen
        </label>}
        <div className="actions">
          <button type="button" className="primary" disabled={busy || !writable || stale || !comparison.next || (mode === 'replace' && !confirmed)}
            onClick={() => { void apply() }}>{busy ? 'Speichert …' : mode === 'merge' ? 'Zusammenführen' : 'Jetzt überschreiben'}</button>
          <button type="button" className="secondary" disabled={busy}
            onClick={() => { setStaged(undefined); setError(''); setConfirmed(false) }}>Import abbrechen</button>
        </div>
      </>}
    </section>
  </Dialog>
}

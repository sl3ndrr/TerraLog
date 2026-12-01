import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { formatDate } from '../domain/journal'
import { journalError, RevisionConflict } from '../data/storage'
import type { Visit, VisitDate } from '../domain/types'
import { validationMessage, visitFields } from '../domain/validation'

type VisitInput = Pick<Visit, 'date' | 'note' | 'link'>
interface VisitEditorProps {
  initial?: Visit
  revision: number
  writable: boolean
  onSave: (entry: VisitInput, revision: number) => Promise<void>
  onCancel: () => void
  onDraftChange: (dirty: boolean, busy: boolean) => void
}
export function VisitEditor({ initial, revision, writable, onSave, onCancel, onDraftChange }: VisitEditorProps) {
  const id = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const [expected, setExpected] = useState(revision)
  const [precision, setPrecision] = useState<VisitDate['precision']>(initial?.date.precision ?? 'day')
  const [year, setYear] = useState(initial ? String(initial.date.year) : '')
  const [month, setMonth] = useState(initial && initial.date.precision !== 'year' ? String(initial.date.month) : '')
  const [day, setDay] = useState(initial?.date.precision === 'day' ? String(initial.date.day) : '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [link, setLink] = useState(initial?.link ?? '')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ message: string; conflict?: boolean }>()
  const [copyFallback, setCopyFallback] = useState(false)

  const dirty = precision !== (initial?.date.precision ?? 'day') || year !== String(initial?.date.year ?? '')
    || (precision !== 'year' && month !== String(initial?.date.precision !== 'year' && initial?.date.month || ''))
    || (precision === 'day' && day !== String(initial?.date.precision === 'day' && initial.date.day || ''))
    || note !== (initial?.note ?? '') || link !== (initial?.link ?? '')
  useLayoutEffect(() => {
    heading.current?.focus()
    return () => { onDraftChange(false, false) }
  }, [onDraftChange])
  useLayoutEffect(() => { onDraftChange(dirty, busy) }, [dirty, busy, onDraftChange])
  const date = precision === 'year' ? { precision, year: Number(year) }
    : precision === 'month' ? { precision, year: Number(year), month: Number(month) }
      : { precision, year: Number(year), month: Number(month), day: Number(day) }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!writable || busy) return
    const result = visitFields.safeParse({ date, note, link: link.trim() || null })
    if (!result.success) {
      setStatus({ message: validationMessage(result.error) })
      return
    }
    setBusy(true)
    setStatus(undefined)
    try {
      await onSave(result.data, expected)
    } catch (error) {
      setStatus({ message: journalError(error), conflict: error instanceof RevisionConflict })
      setBusy(false)
    }
  }

  const validDate = visitFields.shape.date.safeParse(date)
  const draft = [validDate.success ? formatDate(validDate.data) : [day, month, year].filter(Boolean).join('.'), note, link].filter(Boolean).join('\n')
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft)
      setCopyFallback(false)
    } catch {
      setCopyFallback(true)
    }
  }

  return (
    <form className="edit-form" onSubmit={submit} aria-labelledby={id}>
      <h3 id={id} ref={heading} tabIndex={-1}>{initial ? 'Besuch bearbeiten' : 'Neuer Besuch'}</h3>
      <label>Datumsgenauigkeit
        <select value={precision} onChange={event => setPrecision(event.target.value as VisitDate['precision'])}>
          <option value="day">Tag</option><option value="month">Monat</option><option value="year">Jahr</option>
        </select>
      </label>
      <div className="date-fields">
        {precision === 'day' && <label>Tag<input type="number" inputMode="numeric" min="1" max="31" required value={day}
          onChange={event => setDay(event.target.value)} /></label>}
        {precision !== 'year' && <label>Monat<input type="number" inputMode="numeric" min="1" max="12" required value={month}
          onChange={event => setMonth(event.target.value)} /></label>}
        <label>Jahr<input type="number" inputMode="numeric" min="1" max="9999" required value={year}
          onChange={event => setYear(event.target.value)} /></label>
      </div>
      <div className="form-field">
        <label htmlFor={id + '-note'}>Notiz</label>
        <textarea id={id + '-note'} rows={4} value={note} onChange={event => setNote(event.target.value)} />
      </div>
      <label>Album- oder Seitenlink<input type="url" value={link} placeholder="https://…" onChange={event => setLink(event.target.value)} /></label>
      {status && <p role="alert" className="form-error">{status.message}</p>}
      {status?.conflict && <button type="button" className="secondary" onClick={() => { setExpected(revision); setStatus(undefined) }}>
        Aktuelle Revision übernehmen, Entwurf behalten
      </button>}
      <div className="actions editor-actions">
        <button type="submit" className="primary" disabled={busy || !writable}>{busy ? 'Speichert …' : 'Besuch speichern'}</button>
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Abbrechen</button>
        {status && <button type="button" className="secondary" onClick={() => { void copy() }}>Entwurf kopieren</button>}
      </div>
      {copyFallback && <label>Kopierbarer Entwurf<textarea value={draft} autoFocus readOnly onFocus={event => event.currentTarget.select()} /></label>}
    </form>
  )
}

import { sameTarget } from '../domain/journal'
import type { AppStateV1, BackupV1 } from '../domain/types'
import { BACKUP_LIMIT, validationMessage } from '../domain/validation'
import type { Validation } from '../domain/validation'

export type ImportMode = 'merge' | 'replace'
export type Outcome = 'Lokal' | 'Datei' | 'Identitätskonflikt'
export interface FieldDifference {
  field: string
  local: unknown
  file: unknown
  winner: Outcome
}
export interface RowDifference {
  group: string
  id: string
  fields: FieldDifference[]
}
interface Counts { added: number; matching: number; changed: number; removed: number }

export function makeBackup(state: AppStateV1, now = new Date()) {
  const exportedAt = now.toISOString()
  const backup: BackupV1 = { format: 'terralog-backup', version: 1, exportedAt, state }
  return { filename: 'terralog-backup-' + exportedAt.slice(0, 10) + '.json', text: JSON.stringify(backup) }
}

export async function readBackup(file: Pick<Blob, 'size' | 'arrayBuffer'>, validation: Validation): Promise<BackupV1> {
  if (file.size > BACKUP_LIMIT) throw new Error('Die Backup-Datei überschreitet 10 MiB.')
  let value: unknown
  try {
    const buffer = await file.arrayBuffer()
    if (buffer.byteLength > BACKUP_LIMIT) throw new Error('size')
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer))
  } catch {
    throw new Error('Die Datei enthält kein gültiges UTF-8-JSON.')
  }
  const result = validation.backup.safeParse(value)
  if (!result.success) throw new Error(validationMessage(result.error))
  return result.data
}

function equal(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

function compareRows<T extends object>(group: string, local: T[], file: T[], key: (row: T) => string, mode: ImportMode,
  merge: (local: T, file: T) => T, compatible: (local: T, file: T) => boolean = () => true) {
  const localById = new Map(local.map(row => [key(row), row]))
  const nextById = new Map(localById)
  const incomingIds = new Set<string>()
  const differences: RowDifference[] = []
  const counts: Counts = { added: 0, matching: 0, changed: 0, removed: 0 }
  let conflict = false
  for (const row of file) {
    const id = key(row)
    incomingIds.add(id)
    const old = localById.get(id)
    if (!old) {
      counts.added++
      nextById.set(id, row)
      continue
    }
    const changed = (Object.keys(row) as (keyof T)[]).filter(field => !equal(old[field], row[field]))
    if (!changed.length) {
      counts.matching++
      continue
    }
    counts.changed++
    const collides = mode === 'merge' && !compatible(old, row)
    conflict ||= collides
    const winner = mode === 'merge' ? merge(old, row) : row
    differences.push({
      group, id, fields: changed.map(field => ({
        field: String(field), local: old[field], file: row[field],
        winner: collides ? 'Identitätskonflikt' : equal(winner[field], row[field]) ? 'Datei' : 'Lokal',
      })),
    })
    nextById.set(id, winner)
  }
  if (mode === 'replace') {
    counts.removed = local.filter(row => !incomingIds.has(key(row))).length
  }
  return { group, counts, next: mode === 'replace' ? file : [...nextById.values()], differences, conflict }
}

export function compareBackup(local: AppStateV1, file: AppStateV1, mode: ImportMode, validation: Validation) {
  const countries = compareRows('Länder', local.countries, file.countries, row => row.countryId, mode,
    (a, b) => ({ ...a, marked: a.marked || b.marked }))
  const cities = compareRows('Städte', local.cities, file.cities, row => row.id, mode,
    (a, b) => ({ ...a, marked: a.marked || b.marked }), (a, b) => a.countryId === b.countryId)
  const visits = compareRows('Besuche', local.visits, file.visits, row => row.id, mode,
    a => a, (a, b) => sameTarget(a.target, b.target))
  const groups = [countries, cities, visits]
  const theme = mode === 'merge' ? local.theme : file.theme
  const themeChange: FieldDifference | undefined = local.theme === file.theme ? undefined : {
    field: 'theme', local: local.theme, file: file.theme, winner: mode === 'merge' ? 'Lokal' : 'Datei',
  }
  const checked = validation.state.safeParse({
    version: 1, theme, countries: countries.next, cities: cities.next, visits: visits.next,
  })
  const conflict = groups.some(group => group.conflict)
  const error = conflict ? 'Zusammenführen ist wegen widersprüchlicher Stadt- oder Besuchsziele gesperrt.'
    : checked.success ? undefined : validationMessage(checked.error)
  return {
    counts: groups.map(({ group, counts }) => ({ group, ...counts })),
    differences: groups.flatMap(group => group.differences),
    themeChange,
    next: checked.success && !conflict ? checked.data : undefined,
    error,
  }
}

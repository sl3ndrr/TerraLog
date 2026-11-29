import 'fake-indexeddb/auto'
import { deleteDB, openDB } from 'idb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DamagedJournal, JOURNAL_DB, openJournal, RevisionConflict } from '../src/data/storage'
import type { JournalStore } from '../src/data/storage'
import { emptyState, updateCountry } from '../src/domain/journal'
import { createValidation } from '../src/domain/validation'
import { compareBackup, makeBackup, readBackup } from '../src/data/backup'
import { BACKUP_LIMIT } from '../src/domain/validation'
import { saveVisit } from '../src/domain/journal'
import type { AppStateV1, SavedCity, Visit } from '../src/domain/types'

const validation = createValidation(new Set(['DE', 'FR', 'JP']))
const stores: JournalStore[] = []
async function connect() {
  const store = await openJournal(validation)
  stores.push(store)
  return store
}

beforeEach(async () => { await deleteDB(JOURNAL_DB) })
afterEach(() => {
  vi.restoreAllMocks()
  for (const store of stores.splice(0)) store.close()
})

it('speichert erst nach Commit und lädt den Zustand in einer neuen Verbindung', async () => {
  const writer = await connect()
  expect(await writer.read()).toEqual({ revision: 0, state: emptyState() })
  const value = updateCountry({ ...emptyState(), theme: 'dark' }, 'DE', { cityMode: true, marked: true })
  expect(await writer.write(0, value)).toEqual({ revision: 1, state: value })
  const reader = await connect()
  expect(await reader.read()).toEqual({ revision: 1, state: value })
})

it('erkennt gleichzeitige Änderungen auch auf getrennten Verbindungen', async () => {
  const first = await connect()
  const second = await connect()
  const a = updateCountry(emptyState(), 'DE', { marked: true })
  const b = updateCountry(emptyState(), 'FR', { marked: true })
  const writes = await Promise.allSettled([first.write(0, a), second.write(0, b)])
  expect(writes.filter(result => result.status === 'fulfilled')).toHaveLength(1)
  const failed = writes.find(result => result.status === 'rejected')
  expect(failed?.reason).toBeInstanceOf(RevisionConflict)
  const winner = writes.find(result => result.status === 'fulfilled')
  expect(await second.read()).toEqual(winner?.value)
})

it('bewahrt den alten Stand nach einem Quotenfehler und erhöht die Revision nicht', async () => {
  const store = await connect()
  const before = await store.write(0, updateCountry(emptyState(), 'DE', { marked: true }))
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
    throw new DOMException('quota', 'QuotaExceededError')
  })
  await expect(store.write(1, { ...before.state, theme: 'dark' })).rejects.toHaveProperty('name', 'QuotaExceededError')
  expect(await store.read()).toEqual(before)
})

it('bietet einen beschädigten Rohstand und verhindert das Überschreiben', async () => {
  const store = await connect()
  const raw = { revision: 12, state: { ...emptyState(), version: 42 } }
  const db = await openDB(JOURNAL_DB, 1)
  await db.put('snapshots', raw, 'current')
  db.close()
  await expect(store.read()).rejects.toMatchObject({ raw })
  await expect(store.write(12, emptyState())).rejects.toBeInstanceOf(DamagedJournal)
})

it('liest einen verfügbaren Rohstand einer höheren Datenbankversion', async () => {
  const raw = { revision: 2, state: { ...emptyState(), version: 2 } }
  const db = await openDB(JOURNAL_DB, 2, { upgrade(db) { db.createObjectStore('snapshots') } })
  await db.put('snapshots', raw, 'current')
  db.close()
  await expect(openJournal(validation)).rejects.toMatchObject({ raw })
})

const berlin: SavedCity = { id: 'gn:2950159', countryId: 'DE', name: 'Berlin', admin1: '16', point: { lat: 52.52, lon: 13.4 }, marked: false }
const sakura: SavedCity = { id: 'own:3d114435-8301-4895-85b3-ab6e05b44cd5', countryId: 'JP', name: 'Mein Ort 🌸', admin1: null, point: { lat: 35.4, lon: 139.3 }, marked: false }
const localVisit: Visit = { id: 'ea05c870-f642-4797-825d-9ee013d59455', target: { kind: 'city', countryId: 'DE', cityId: berlin.id },
  date: { precision: 'month', year: 2024, month: 3 }, note: 'Nur lokal', link: null }
const local: AppStateV1 = saveVisit({ ...updateCountry(emptyState(), 'DE', { cityMode: true }), theme: 'dark' }, localVisit, berlin)
const fromFile: AppStateV1 = {
  ...local, theme: 'light',
  countries: [{ countryId: 'DE', cityMode: false, marked: true }],
  cities: [{ ...berlin, name: 'Berlin aus Datei', admin1: '01', point: { lat: 1, lon: 2 }, marked: true }, sakura],
  visits: [{ ...localVisit, note: 'Aus Datei' }],
}

it('exportiert alle persistenten Daten und stellt sie exakt in einem leeren Reisebuch wieder her', async () => {
  const { text, filename } = makeBackup(fromFile, new Date('2024-02-29T23:00:00.000Z'))
  expect(filename).toBe('terralog-backup-2024-02-29.json')
  const backup = await readBackup(new Blob([text]), validation)
  expect(backup.exportedAt).toBe('2024-02-29T23:00:00.000Z')
  expect(Object.keys(backup).sort()).toEqual(['exportedAt', 'format', 'state', 'version'])
  const plan = compareBackup(emptyState(), backup.state, 'replace', validation)
  const store = await connect()
  await store.write(0, plan.next!)
  expect((await store.read()).state).toEqual(fromFile)
})

it('bevorzugt lokale Felder beim Zusammenführen und übernimmt nur zusätzliche Marken und neue IDs', () => {
  const result = compareBackup(local, fromFile, 'merge', validation)
  expect(result.error).toBeUndefined()
  expect(result.next).toEqual({
    ...local,
    countries: [{ countryId: 'DE', cityMode: true, marked: true }],
    cities: [{ ...berlin, marked: true }, sakura],
  })
  const city = result.differences.find(row => row.id === berlin.id)
  expect(city?.fields.find(field => field.field === 'marked')?.winner).toBe('Datei')
  expect(city?.fields.find(field => field.field === 'name')?.winner).toBe('Lokal')
  expect(compareBackup(result.next!, fromFile, 'merge', validation).next).toEqual(result.next)
})

it('sperrt widersprüchliche Stadt- und Besuchsziele beim Zusammenführen', () => {
  const shiftedCity = { ...berlin, countryId: 'FR' }
  const wrongCity = { ...local, cities: [shiftedCity], visits: [] }
  const wrongVisit = { ...local, visits: [{ ...localVisit, target: { kind: 'country' as const, countryId: 'DE' } }] }
  for (const file of [wrongCity, wrongVisit]) {
    const merge = compareBackup(local, file, 'merge', validation)
    expect(merge.next).toBeUndefined()
    expect(merge.error).toContain('widersprüchlicher')
    expect(merge.differences.some(row => row.fields.some(field => field.winner === 'Identitätskonflikt'))).toBe(true)
    expect(compareBackup(local, file, 'replace', validation).next).toEqual(file)
  }
  const replaced = compareBackup(fromFile, emptyState(), 'replace', validation)
  expect(replaced.counts.map(row => row.removed)).toEqual([1, 2, 1])
})

it('weist falsch versionierte, beschädigte und verwaiste Backups mit Feldpfad zurück', async () => {
  const valid = JSON.parse(makeBackup(local).text)
  for (const [backup, path] of [
    [{ ...valid, version: 2 }, 'version'],
    [{ ...valid, state: { ...local, version: 2 } }, 'state.version'],
    [{ ...valid, state: { ...local, cities: [] } }, 'state.visits[0].target.cityId'],
    [{ ...valid, state: { ...local, visits: [localVisit, localVisit] } }, 'state.visits[1].id'],
    [{ ...valid, state: { ...local, revision: 15 } }, 'state'],
    [{ ...valid, exportedAt: '2024-01-01' }, 'exportedAt'],
  ] as const) {
    await expect(readBackup(new Blob([JSON.stringify(backup)]), validation)).rejects.toThrow(path)
  }
  await expect(readBackup(new Blob([Uint8Array.of(0xff)]), validation)).rejects.toThrow('UTF-8')
})

it('prüft die Backup-Dateigröße vor dem Lesen und die Gesamtgröße nach dem Zusammenführen', async () => {
  const arrayBuffer = vi.fn()
  await expect(readBackup({ size: BACKUP_LIMIT + 1, arrayBuffer }, validation)).rejects.toThrow('10 MiB')
  expect(arrayBuffer).not.toHaveBeenCalled()
  const state = (offset: number): AppStateV1 => ({
    ...local, visits: Array.from({ length: 270 }, (_, i) => ({
      ...localVisit, id: '00000000-0000-4000-8000-' + String(i + offset).padStart(12, '0'), note: '🌍'.repeat(4000),
    })),
  })
  expect(validation.state.safeParse(state(0)).success).toBe(true)
  expect(validation.state.safeParse(state(300)).success).toBe(true)
  expect(compareBackup(state(0), state(300), 'merge', validation).error).toContain('8 MiB')
})

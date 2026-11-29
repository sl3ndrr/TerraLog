import 'fake-indexeddb/auto'
import { deleteDB, openDB } from 'idb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DamagedJournal, JOURNAL_DB, openJournal, RevisionConflict } from '../src/data/storage'
import type { JournalStore } from '../src/data/storage'
import { emptyState, updateCountry } from '../src/domain/journal'
import { createValidation } from '../src/domain/validation'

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

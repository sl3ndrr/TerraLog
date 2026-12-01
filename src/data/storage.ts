import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import { emptyState } from '../domain/journal'
import type { AppStateV1, StoredStateV1 } from '../domain/types'
import { validationMessage } from '../domain/validation'
import type { Validation } from '../domain/validation'

export const JOURNAL_DB = 'TerraLog:journal'
const storeName = 'snapshots'
const currentKey = 'current'

interface JournalDB extends DBSchema {
  snapshots: { key: typeof currentKey; value: unknown }
}

export class RevisionConflict extends Error {
  constructor() {
    super('Dieses Reisebuch wurde in einem anderen Tab geändert. Dein Entwurf ist noch vorhanden.')
  }
}
export class DamagedJournal extends Error {
  constructor(message: string, readonly raw: unknown) {
    super(message)
  }
}

export function journalError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'QuotaExceededError') return 'Der Browserspeicher ist voll. Die Änderung wurde nicht gespeichert.'
    return 'Der lokale Browserspeicher ist gerade nicht verfügbar.'
  }
  return error instanceof Error ? error.message : 'Der lokale Browserspeicher ist gerade nicht verfügbar.'
}

export interface JournalStore {
  read(): Promise<StoredStateV1>
  write(expected: number, next: AppStateV1): Promise<StoredStateV1>
  close(): void
}

async function openVersionOne(): Promise<IDBPDatabase<JournalDB>> {
  let wasBlocked = false
  try {
    return await new Promise((resolve, reject) => {
      const opened = openDB<JournalDB>(JOURNAL_DB, 1, {
        upgrade(db) { db.createObjectStore(storeName) },
        blocked() {
          wasBlocked = true
          reject(new Error('Ein anderer Tab blockiert das lokale Reisebuch. Schließe ihn und versuche es erneut.'))
        },
        blocking(_current, _next, _event) {
          // Closing on versionchange lets another tab finish its upgrade.
          // The next read will surface the unavailable or upgraded store.
          void opened.then(db => db.close(), () => undefined)
        },
      })
      void opened.then(db => {
        if (wasBlocked) db.close()
        else resolve(db)
      }, reject)
    })
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'VersionError') throw error
    let raw: unknown
    try {
      const db = await openDB<JournalDB>(JOURNAL_DB)
      try {
        if (db.objectStoreNames.contains(storeName)) raw = await db.get(storeName, currentKey)
      } finally {
        db.close()
      }
    } catch {
      // A higher database version still disables writes if reading fails.
    }
    throw new DamagedJournal('Dieses Reisebuch verwendet eine neuere Datenbankversion.', raw)
  }
}

export async function openJournal(validation: Validation, onExternalChange: (revision: number) => void = () => {}): Promise<JournalStore> {
  const db = await openVersionOne()
  if (!db.objectStoreNames.contains(storeName)) {
    db.close()
    throw new DamagedJournal('Der lokale Reisebuchspeicher ist beschädigt.', undefined)
  }
  let channel: BroadcastChannel | undefined
  try {
    channel = new BroadcastChannel(JOURNAL_DB)
    channel.addEventListener('message', event => {
      if (Number.isSafeInteger(event.data) && event.data >= 0) onExternalChange(event.data)
    })
  } catch {
    // Window focus also refreshes the journal when channels are unavailable.
  }

  function decode(raw: unknown): StoredStateV1 {
    if (raw === undefined) return { revision: 0, state: emptyState() }
    const result = validation.stored.safeParse(raw)
    if (!result.success) throw new DamagedJournal('Reisebuchbestand nicht lesbar – ' + validationMessage(result.error), raw)
    return result.data
  }

  return {
    async read() { return decode(await db.get(storeName, currentKey)) },
    async write(expected, next) {
      const result = validation.state.safeParse(next)
      if (!result.success) throw new Error(validationMessage(result.error))
      const transaction = db.transaction(storeName, 'readwrite')
      const done = transaction.done
      void done.catch(() => undefined)
      let snapshot: StoredStateV1
      try {
        const current = decode(await transaction.store.get(currentKey))
        if (current.revision !== expected) throw new RevisionConflict()
        if (current.revision === Number.MAX_SAFE_INTEGER) throw new Error('Der Revisionszähler ist ausgeschöpft.')
        snapshot = { revision: current.revision + 1, state: result.data }
        await transaction.store.put(snapshot, currentKey)
        await done
      } catch (error) {
        try { transaction.abort() } catch { /* It has already aborted. */ }
        await done.catch(() => undefined)
        throw error
      }
      try { channel?.postMessage(snapshot.revision) } catch { /* The tab can close during a write. */ }
      return snapshot
    },
    close() {
      channel?.close()
      db.close()
    },
  }
}

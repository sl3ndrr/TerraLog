import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AppStateV1, StoredStateV1 } from '../domain/types'
import type { Validation } from '../domain/validation'
import { DamagedJournal, journalError, openJournal, RevisionConflict } from './storage'
import type { JournalStore } from './storage'

export type Commit = (update: (state: AppStateV1) => AppStateV1, expected?: number) => Promise<StoredStateV1>
type JournalNotice = { message: string; raw?: unknown }

export function useJournal(enabled: boolean, validation: Validation | undefined) {
  const [snapshot, setSnapshot] = useState<StoredStateV1>()
  const [issue, setIssue] = useState<JournalNotice>()
  const [saved, setSaved] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [ready, setReady] = useState(false)
  const last = useRef<StoredStateV1 | undefined>(undefined)
  const currentStore = useRef<JournalStore | undefined>(undefined)
  const readIssue = useRef<JournalNotice | undefined>(undefined)
  const refreshCurrent = useRef<(() => Promise<void>) | undefined>(undefined)

  function accept(value: StoredStateV1) {
    if (!last.current || last.current.revision < value.revision) {
      last.current = value
      setSnapshot(value)
    }
  }
  function showIssue(error: unknown) {
    const problem = {
      message: journalError(error),
      raw: error instanceof DamagedJournal ? error.raw : undefined,
    }
    readIssue.current = problem
    setIssue(problem)
  }

  useLayoutEffect(() => { setReady(false) }, [enabled, validation, attempt])
  useEffect(() => {
    if (!enabled || !validation) return
    let disposed = false
    let store: JournalStore | undefined
    let reading: Promise<void> | undefined
    let refreshAgain = false
    const refresh = () => {
      if (!store || disposed) return Promise.resolve()
      if (reading) {
        refreshAgain = true
        return reading
      }
      const connection = store
      reading = (async () => {
        do {
          refreshAgain = false
          try {
            const value = await connection.read()
            if (disposed) return
            accept(value)
            if (readIssue.current) {
              readIssue.current = undefined
              setIssue(undefined)
            }
            setReady(true)
          } catch (error) {
            if (!disposed) showIssue(error)
          }
        } while (refreshAgain && !disposed)
      })().finally(() => { reading = undefined })
      return reading
    }
    refreshCurrent.current = refresh
    const focus = () => { void refresh() }
    window.addEventListener('focus', focus)
    void openJournal(validation, revision => {
      if (!last.current || readIssue.current || revision > last.current.revision) void refresh()
    }).then(connection => {
      if (disposed) {
        connection.close()
        return
      }
      store = connection
      currentStore.current = connection
      return refresh()
    }).catch(error => { if (!disposed) showIssue(error) })
    return () => {
      disposed = true
      currentStore.current = undefined
      refreshCurrent.current = undefined
      window.removeEventListener('focus', focus)
      store?.close()
    }
  }, [enabled, validation, attempt])

  const commit: Commit = async (update, expected) => {
    const store = currentStore.current
    const before = last.current
    if (!store || !before || readIssue.current) throw new Error(readIssue.current?.message ?? 'Das Reisebuch wird geladen.')
    setSaved('')
    if (expected !== undefined && expected !== before.revision) throw new RevisionConflict()
    try {
      const value = await store.write(expected ?? before.revision, update(before.state))
      if (currentStore.current === store) {
        accept(value)
        setSaved('Gespeichert')
      }
      return value
    } catch (error) {
      if (error instanceof RevisionConflict) await refreshCurrent.current?.()
      if (error instanceof DamagedJournal) showIssue(error)
      throw error
    }
  }
  return { snapshot, issue, saved, commit, writable: ready && !issue, retry: () => setAttempt(attempt => attempt + 1) }
}

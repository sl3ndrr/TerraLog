import { useEffect, useMemo, useState } from 'react'
import type { SessionView } from '../domain/types'
import type { Validation } from '../domain/validation'
import { decodeShare, INVALID_SHARE } from './codec'

const journal: SessionView = { mode: 'journal', selected: null }
type Resolution = { address: string; view: SessionView }
export function useShareSession(validation: Validation | undefined) {
  const [address, setAddress] = useState(() => window.location.href)
  const [resolved, setResolved] = useState<Resolution>()
  const url = useMemo(() => new URL(address), [address])

  useEffect(() => {
    const readAddress = () => setAddress(window.location.href)
    window.addEventListener('hashchange', readAddress)
    window.addEventListener('popstate', readAddress)
    return () => {
      window.removeEventListener('hashchange', readAddress)
      window.removeEventListener('popstate', readAddress)
    }
  }, [])
  useEffect(() => {
    if (!url.hash || !validation) return
    let current = true
    void decodeShare(url, validation).then(payload => {
      if (current) setResolved({ address: url.href, view: { mode: 'share', payload } })
    }, () => {
      if (current) setResolved({ address: url.href, view: { mode: 'invalid-share', message: INVALID_SHARE } })
    })
    return () => { current = false }
  }, [url, validation])

  function navigate(next: string | URL) {
    window.history.pushState(null, '', next)
    setAddress(window.location.href)
  }
  return {
    address,
    view: !url.hash ? journal : resolved?.address === address ? resolved.view : undefined,
    openShare: navigate,
    showJournal: () => navigate(new URL(import.meta.env.BASE_URL, url.origin)),
  }
}

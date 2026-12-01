import { useCallback, useLayoutEffect, useState } from 'react'
import type { Theme } from '../domain/types'

// The pre-paint script in index.html reads the same key.
const key = 'TerraLog:theme'
const query = '(prefers-color-scheme: dark)'
export type ColorTheme = Exclude<Theme, 'system'>

function readPreference(value: string | null): Theme | undefined {
  if (value === 'light' || value === 'dark' || value === 'system') return value
}

function read(): Theme | undefined {
  try { return readPreference(localStorage.getItem(key)) } catch { return undefined }
}

export function useTheme(legacy: Theme | undefined) {
  const [stored, setStored] = useState(read)
  const [systemDark, setSystemDark] = useState(() => matchMedia(query).matches)
  const preference = stored ?? 'system'
  const color: ColorTheme = preference === 'system' ? systemDark ? 'dark' : 'light' : preference

  const setPreference = useCallback((value: Theme) => {
    try { localStorage.setItem(key, value) } catch { /* Keep the preference for this session. */ }
    setStored(value)
  }, [])

  useLayoutEffect(() => {
    if (stored === undefined && legacy !== undefined) setPreference(read() ?? legacy)
  }, [legacy, setPreference, stored])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = color
    document.documentElement.style.colorScheme = color
  }, [color])

  useLayoutEffect(() => {
    const media = matchMedia(query)
    const onMediaChange = () => setSystemDark(media.matches)
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setStored(read() ?? 'system')
    }
    media.addEventListener('change', onMediaChange)
    window.addEventListener('storage', onStorage)
    onMediaChange()
    return () => {
      media.removeEventListener('change', onMediaChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  return { color, preference, setPreference }
}

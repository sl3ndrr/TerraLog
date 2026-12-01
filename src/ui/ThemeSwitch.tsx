import { useRef } from 'react'
import type { Theme } from '../domain/types'
import type { ColorTheme } from '../data/useTheme'

export function ThemeSwitch({ color, preference, onChange }: {
  color: ColorTheme
  preference: Theme
  onChange: (theme: Theme) => void
}) {
  const dark = color === 'dark'
  const toggle = useRef<HTMLButtonElement>(null)
  return <div className="theme-control">
    <button ref={toggle} className="theme-switch" type="button" role="switch" aria-label="Dunkelmodus"
      aria-checked={dark} onClick={() => onChange(dark ? 'light' : 'dark')}>
      <span className="theme-track" aria-hidden="true">
        <span className="theme-thumb">
          <svg className="theme-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
          </svg>
          <svg className="theme-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
            <path d="M20.8 15.1A9.3 9.3 0 0 1 8.9 3.2a9.3 9.3 0 1 0 11.9 11.9Z" />
          </svg>
        </span>
      </span>
    </button>
    {preference !== 'system' && <button className="theme-reset text-button" type="button"
      aria-label="Systemfarbschema verwenden" title="Systemfarbschema verwenden"
      onClick={() => {
        toggle.current?.focus()
        onChange('system')
      }}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8m-4-4v4" />
      </svg>
    </button>}
  </div>
}

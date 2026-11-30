import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

export interface SearchOption<T> {
  key: string
  name: string
  context?: string
  terms?: string
  value: T
}
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('de').replace(/ß/g, 'ss').trim()

interface SearchProps<T> {
  label: string
  placeholder: string
  options: SearchOption<T>[]
  onSelect: (value: T) => void
  empty: string
}
export function PlaceSearch<T>({ label, placeholder, options, onSelect, empty }: SearchProps<T>) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const results = useMemo(() => {
    const token = normalize(query)
    return options.filter(option => normalize([option.name, option.terms, option.context].filter(Boolean).join(' ')).includes(token))
  }, [query, options])
  const active = results[Math.min(cursor, results.length - 1)]

  useEffect(() => {
    if (open && active) document.getElementById(id + active.key)?.scrollIntoView({ block: 'nearest' })
  }, [active, id, open])

  function choose(option: SearchOption<T>) {
    setOpen(false)
    setQuery('')
    setCursor(0)
    onSelect(option.value)
  }

  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        setCursor(event.key === 'ArrowUp' ? Math.max(0, results.length - 1) : 0)
      } else if (results.length) {
        setCursor((Math.min(cursor, results.length - 1) + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
      }
    }
    if (event.key === 'Enter' && open && active) {
      event.preventDefault()
      choose(active)
    }
  }

  return (
    <div className="place-search">
      <label className="sr-only" htmlFor={id}>{label}</label>
      <div className="search-input">
        <svg className="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <line x1="20" y1="20" x2="16.2" y2="16.2" />
        </svg>
        <input ref={inputRef} id={id} type="search" role="combobox" autoComplete="off" autoCorrect="off" spellCheck={false}
          placeholder={placeholder} value={query} aria-expanded={open} aria-controls={id + '-options'} aria-autocomplete="list"
          aria-activedescendant={open && active ? id + active.key : undefined}
          onFocus={() => { if (query) setOpen(true) }} onClick={() => setOpen(true)} onBlur={() => setOpen(false)}
          onChange={event => { setQuery(event.target.value); setCursor(0); setOpen(true) }} onKeyDown={keyboard} />
        {query && <button type="button" className="search-clear" aria-label="Suche löschen"
          onMouseDown={event => event.preventDefault()}
          onClick={() => { setQuery(''); setCursor(0); setOpen(true); inputRef.current?.focus() }}>×</button>}
      </div>
      <div className="search-results" hidden={!open}>
        <ul id={id + '-options'} role="listbox" aria-label={label}>
          {open && results.map(option => (
            <li key={option.key} id={id + option.key} role="option" aria-selected={option.key === active?.key}
              onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
              <span>{option.name}</span>{option.context && <small>{option.context}</small>}
            </li>
          ))}
        </ul>
        {open && !results.length && <p role="status">{empty}</p>}
      </div>
    </div>
  )
}

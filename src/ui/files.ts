export function downloadJson(filename: string, text: string) {
  const href = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export function downloadRawJournal(raw: unknown) {
  const seen = new WeakSet<object>()
  const text = JSON.stringify(raw, (_key, value: unknown) => {
    if (typeof value === 'bigint') return String(value)
    if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) return '[Zirkuläre Referenz]'
      seen.add(value)
    }
    if (value instanceof Map) return [...value]
    if (value instanceof Set) return [...value]
    return value
  }, 2)
  downloadJson('terralog-rohdaten.json', text ?? String(raw))
}

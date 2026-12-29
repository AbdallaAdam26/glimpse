import type { Text } from '@codemirror/state'

export const maxCallerSites = 12
export type CallerSites = { callers: Array<{ name: string, line: number, from: number }>, partial: boolean }

export function addCaller(entry: CallerSites, doc: Text, name: string, from: number) {
  const line = doc.lineAt(from).number
  if (entry.callers.some(site => site.line === line && site.name === name)) return
  if (entry.callers.length === maxCallerSites) entry.partial = true
  else entry.callers.push({ name, line, from })
}

export function callerExcerptRange(text: string, offset = 0) {
  const limit = 160
  const start = text.length <= limit ? 0 : Math.max(0, Math.min(offset - 24, text.length - limit + 1))
  const end = start + limit - (start ? 1 : 0)
  const clipped = end < text.length
  const slice = text.slice(start, clipped ? end - 1 : end)
  const skip = /^[\uDC00-\uDFFF]/.test(slice) ? 1 : 0
  const source = slice.slice(skip).replace(/[\uD800-\uDBFF]$/, '').replace(/[\r\n\u2028\u2029]/g, ' ')
  const left = source.trimStart()
  const visible = left.trimEnd()
  const from = (Math.trunc(start) || 0) + skip + source.length - left.length
  const prefix = start ? 1 : 0
  const excerpt = (prefix ? '…' : '') + visible + (clipped ? '…' : '')
  return { excerpt, from, to: from + visible.length, prefix }
}

export function callerExcerpt(text: string, offset = 0) {
  return callerExcerptRange(text, offset).excerpt
}

export function callerExcerpts(doc: Text, entry: CallerSites) {
  return entry.callers.map(({ name, line, from }) => {
    const row = doc.line(line)
    return { name, line, excerpt: callerExcerpt(row.text, from - row.from) }
  })
}

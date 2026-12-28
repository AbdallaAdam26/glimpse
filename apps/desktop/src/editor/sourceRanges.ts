export type SourceRange = {
  kind: 'block' | 'documentation' | 'import' | 'definition'
  label: string
  from: number
  to: number
  line: number
  endLine: number
}

let cached: { text: string, breaks: number[] } | undefined

function originalOffset(position: number, breaks: number[]) {
  let low = 0, high = breaks.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (breaks[mid] < position) low = mid + 1
    else high = mid
  }
  return position + low
}

export function sliceSource(text: string, { from, to }: { from: number, to: number }): string {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to <= from || to > text.length) return ''
  if (cached?.text !== text) {
    const breaks: number[] = []
    for (let i = text.indexOf('\r\n'); i >= 0; i = text.indexOf('\r\n', i + 2)) breaks.push(i - breaks.length)
    cached = { text, breaks }
  }
  if (to > text.length - cached.breaks.length) return ''
  return text.slice(originalOffset(from, cached.breaks), originalOffset(to, cached.breaks))
}

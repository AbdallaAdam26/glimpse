const maxBytes = 128 * 1024
const encoder = new TextEncoder()

function scan(text: string, first = 0, last = 0) {
  if (typeof text !== 'string' || !text.length || text.length > maxBytes ||
      /[\0\uD800-\uDFFF]/u.test(text) || encoder.encode(text).length > maxBytes) return null

  let count = 0
  let from = 0
  let to = 0
  for (let i = 0; i < text.length;) {
    count++
    if (count === first) from = i
    while (i < text.length && text[i] !== '\r' && text[i] !== '\n') i++
    if (count === last) {
      to = i
      break
    }
    i += text[i] === '\r' && text[i + 1] === '\n' ? 2 : 1
  }
  return { count, from, to }
}

export function attachmentLineCount(text: string): number {
  return scan(text)?.count ?? 0
}

export function attachmentRange(text: string, first: number, last: number) {
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first) return null
  const range = scan(text, first, last)
  if (!range || range.count !== last || range.from === range.to) return null
  const source = text.slice(range.from, range.to)
  return { source, bytes: encoder.encode(source).length, line: first, endLine: last }
}

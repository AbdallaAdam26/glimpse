import { warningOmissions } from './sourceWarnings'

const keyMarker = /-----(BEGIN|END) ((?:(?:RSA|DSA|EC|OPENSSH|ENCRYPTED) )?PRIVATE KEY)-----/g

function pendingDelimiter(line: string, delimiter: string) {
  const opening = /(?:^|[:=])[ \t]*(```|"""|'''|["'`])/g
  let cursor = 0
  while (cursor < line.length) {
    if (!delimiter) {
      opening.lastIndex = cursor
      const match = opening.exec(line)
      if (!match) break
      delimiter = match[1]
      cursor = opening.lastIndex
    }
    if (line[cursor] === '\\') cursor += 2
    else if (delimiter === '`' && line.startsWith('${', cursor)) return null
    else if (line.startsWith(delimiter, cursor)) {
      cursor += delimiter.length
      delimiter = ''
    } else cursor++
  }
  return delimiter
}

export function contextOmissions(source: string, omitted: ReadonlySet<number>): { source: string; lines: number[] } | null {
  const plan = warningOmissions(source, omitted)
  if (!plan) return null
  const { hidden, lines } = plan
  if (!omitted.size) return { source, lines }

  let line = 0
  let delimiter = ''
  let key = ''
  const preview: string[] = []
  for (const [whole, content, ending] of source.matchAll(/([^\r\n]*)(\r\n?|\n|$)/g)) {
    if (!hidden.has(++line) && !key) {
      if (delimiter) return null
      preview.push(whole)
      continue
    }
    for (const [, marker, kind] of content.matchAll(keyMarker)) {
      if (marker === 'BEGIN' && !key) key = kind
      else if (marker === 'END' && kind === key) key = ''
      else return null
    }
    const next = pendingDelimiter(content, delimiter)
    if (next === null) return null
    delimiter = next
    preview.push('[omitted]' + ending)
  }
  if (key || delimiter) return null
  return { source: preview.join(''), lines }
}

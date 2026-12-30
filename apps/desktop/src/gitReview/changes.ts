import { diff } from '@codemirror/merge'

type Row = { side: 'HEAD' | 'Editor'; line: number; text: string; ending: string }

function lines(text: string) {
  if (text.length > 300_000) return
  const rows: string[] = []
  for (const match of text.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
    if (!match[0]) break
    if (rows.length >= 10_000 || match[0].length > 10_000) return
    rows.push(match[0])
  }
  return rows
}

export function changes(original: string, buffer: string) {
  const before = lines(original)
  const after = lines(buffer)
  if (!before || !after) return
  const tokens = new Map<string, string>()
  function encode(rows: string[]) {
    return rows.map(row => {
      if (!tokens.has(row)) tokens.set(row, String.fromCharCode(tokens.size + 256))
      return tokens.get(row)
    }).join('')
  }
  const rows: Row[] = []
  let added = 0
  let removed = 0
  function append(source: string[], from: number, to: number, side: Row['side']) {
    for (let i = from; i < to && rows.length < 200; i++) {
      const raw = source[i]
      const text = raw.replace(/[\r\n]+$/, '')
      const ending = raw.endsWith('\r\n') ? 'CRLF' : raw.endsWith('\n') ? 'LF' : raw.endsWith('\r') ? 'CR' : 'No newline'
      rows.push({ side, line: i + 1, text, ending })
    }
  }
  for (const change of diff(encode(before), encode(after), { scanLimit: 500, timeout: 60 })) {
    removed += change.toA - change.fromA
    added += change.toB - change.fromB
    append(before, change.fromA, change.toA, 'HEAD')
    append(after, change.fromB, change.toB, 'Editor')
  }
  return { added, removed, rows }
}

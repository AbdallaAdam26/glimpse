export type Match = { line: number; from: number; to: number; text: string; replacement: string }
export type FoundFile = { relativePath: string; matches: Match[] }
export type Everything = { files: FoundFile[]; truncated: boolean; skipped: number }

/** Puts the replacements in, as long as every line still reads the way it did when it was found. */
export function replaceMatches(text: string, matches: readonly Match[]) {
  const pieces = text.split(/(\r\n?|\n)/)
  const byLine = new Map<number, Match[]>()
  for (const match of matches) byLine.set(match.line, [...byLine.get(match.line) ?? [], match])
  // The search only counts \n as a new line, so an old-style lone \r stays inside one.
  const rows: number[] = [0]
  for (let at = 1; at < pieces.length; at += 2) if (pieces[at] !== '\r') rows.push(at + 1)
  for (const [line, list] of byLine) {
    const at = rows[line - 1]
    if (at === undefined || pieces[at] !== list[0].text) throw new Error('A file changed since the search. Search again.')
    let row = pieces[at]
    for (const { from, to, replacement } of [...list].sort((a, b) => b.from - a.from)) row = row.slice(0, from) + replacement + row.slice(to)
    pieces[at] = row
  }
  return pieces.join('')
}

/** The part of a line worth showing in a narrow list. */
export function around({ text, from, to }: Match) {
  const start = Math.max(0, from - 18)
  return { before: (start ? '…' : '') + text.slice(start, from).trimStart(), match: text.slice(from, to), after: text.slice(to, to + 120) }
}

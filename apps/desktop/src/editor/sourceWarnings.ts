type SourceWarning = { line: number; kind: 'credential' | 'private-key' }

const warningLimit = 10
const privateKey = /-----BEGIN (?:(?:RSA|DSA|EC|OPENSSH|ENCRYPTED) )?PRIVATE KEY-----/

const reference = /^\$(?:[\w.]+|\{[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*\})$/

const spacing = /[ \t\r\n]/

function literalValue(source: string, start: number, end: number) {
  while (start < end && spacing.test(source[start])) start++
  while (end > start && spacing.test(source[end - 1])) end--
  return start < end && !reference.test(source.slice(start, end))
}

function literalRange(source: string, opening: number, first: number, extent: boolean) {
  const quote = source[opening]
  const triple = source.startsWith(quote.repeat(3), opening)
  const delimiter = triple ? quote.repeat(3) : quote
  const start = opening + delimiter.length
  let last = first
  let escaped = false
  for (let i = start; i < source.length; i++) {
    if (!escaped && source.startsWith(delimiter, i)) {
      const flagged = triple || first !== last || literalValue(source, start, i)
      return { first, last, next: i + delimiter.length, flagged }
    }
    if (source[i] === '\r' || source[i] === '\n') {
      if (!extent || (!triple && quote !== '`')) break
      if (source[i] === '\r' && source[i + 1] === '\n') i++
      if (i + 1 < source.length) last++
    }
    escaped = !escaped && source[i] === '\\'
  }
  return { first, last, next: source.length, flagged: true }
}

function credentialLine(line: string, source: string, offset: number, keyLine: number, extent: boolean) {
  let found: { first: number; last: number } | undefined
  const assignment = /(?<![\p{ID_Continue}$-])(["']?)(?:password|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|authorization|proxy-authorization|x-api-key)\1[ \t]*(?::[ \t]*(?:string|&?str)[ \t]*)?[:=][ \t]*(?=["'\x60]|$)/giu
  while (assignment.exec(line)) {
    let opening = offset + assignment.lastIndex
    let valueLine = keyLine
    while (opening < source.length && spacing.test(source[opening])) {
      if (source[opening] === '\r' || (source[opening] === '\n' && source[opening - 1] !== '\r')) valueLine++
      opening++
    }
    const quote = source[opening]
    if (quote !== '"' && quote !== "'" && quote !== '\x60') return found
    const range = literalRange(source, opening, valueLine, extent)
    assignment.lastIndex = range.next - offset
    if (range.flagged) found = range
  }
  return found
}

function scanWarnings(source: string, hidden?: Set<number>): SourceWarning[] {
  let follow = 0
  const warnings: SourceWarning[] = []
  let line = 1
  for (const match of source.matchAll(/[^\r\n]+|\r\n?|\n/g)) {
    const part = match[0]
    if (part[0] === '\r' || part[0] === '\n') {
      line++
      continue
    }
    if (warnings.length < warningLimit && privateKey.test(part)) warnings.push({ line, kind: 'private-key' })
    const selected = hidden && hidden.has(line)
    if (warnings.length < warningLimit || selected) {
      const range = credentialLine(part, source, match.index, line, !!selected)
      if (range && warnings.length < warningLimit) warnings.push({ line, kind: 'credential' })
      if (range && selected) {
        for (let i = range.first; i <= range.last; i++) hidden.add(i)
        follow = Math.max(follow, range.last)
      }
    }
    if (warnings.length === warningLimit && line >= follow) break
  }
  return warnings
}

export function sourceWarnings(source: string): SourceWarning[] {
  return scanWarnings(source)
}

export function warningOmissions(source: string, omitted: ReadonlySet<number>) {
  if (omitted.size > warningLimit) return null
  const hidden = new Set(omitted)
  const flagged = new Set(scanWarnings(source, hidden).map(warning => warning.line))
  for (const line of omitted) {
    if (!flagged.has(line)) return null
  }
  return { hidden, lines: [...flagged] }
}

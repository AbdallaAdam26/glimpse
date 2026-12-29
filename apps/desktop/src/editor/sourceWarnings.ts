type SourceWarning = { line: number; kind: 'credential' | 'private-key' }

const warningLimit = 10
const privateKey = /-----BEGIN (?:(?:RSA|DSA|EC|OPENSSH|ENCRYPTED) )?PRIVATE KEY-----/

const reference = /^\$(?:[\w.]+|\{[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*\})$/

function credentialLine(line: string, source: string, offset: number, keyLine: number) {
  let found: number | undefined
  const assignment = /(?<![\p{ID_Continue}$-])(["']?)(?:password|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|authorization|proxy-authorization|x-api-key)\1[ \t]*(?::[ \t]*(?:string|&?str)[ \t]*)?[:=][ \t]*(?=["'\x60]|$)/giu
  while (assignment.exec(line)) {
    let opening = offset + assignment.lastIndex
    let valueLine = keyLine
    while (opening < source.length && /[ \t\r\n]/.test(source[opening])) {
      if (source[opening] === '\r' || (source[opening] === '\n' && source[opening - 1] !== '\r')) valueLine++
      opening++
    }
    const quote = source[opening]
    if (quote !== '"' && quote !== "'" && quote !== '\x60') return found
    const start = opening + 1
    let end = start
    while (end < source.length && source[end] !== quote) {
      if (source[end] === '\\') end++
      if (source[end] === '\r' || source[end] === '\n') return valueLine
      end++
    }
    if (end >= source.length) return valueLine
    assignment.lastIndex = end + 1 - offset
    const value = source.slice(start, end).trim()
    if (value && !reference.test(value)) found = valueLine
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
      const opening = credentialLine(part, source, match.index, line)
      if (opening && warnings.length < warningLimit) warnings.push({ line, kind: 'credential' })
      if (opening && selected) {
        hidden.add(opening)
        follow = opening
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

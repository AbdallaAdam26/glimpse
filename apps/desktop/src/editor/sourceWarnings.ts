type SourceWarning = { line: number; kind: 'credential' | 'private-key' }

const privateKey = /-----BEGIN (?:(?:RSA|DSA|EC|OPENSSH|ENCRYPTED) )?PRIVATE KEY-----/

const reference = /^\$(?:[\w.]+|\{[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*\})$/

function hasCredential(line: string) {
  const assignment = /(?<![\p{ID_Continue}$-])(["']?)(?:password|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|authorization|proxy-authorization|x-api-key)\1[ \t]*(?::[ \t]*(?:string|&?str)[ \t]*)?[:=][ \t]*(["'\x60])/giu
  for (let match; (match = assignment.exec(line));) {
    const start = assignment.lastIndex
    let end = start
    while (end < line.length && line[end] !== match[2]) {
      end += line[end] === '\\' ? 2 : 1
    }
    if (end >= line.length) return true
    assignment.lastIndex = end + 1
    const value = line.slice(start, end).trim()
    if (value && !reference.test(value)) return true
  }
  return false
}

export function sourceWarnings(source: string): SourceWarning[] {
  const warnings: SourceWarning[] = []
  let line = 1
  for (const [part] of source.matchAll(/[^\r\n]+|\r\n?|\n/g)) {
    if (part[0] === '\r' || part[0] === '\n') {
      line++
      continue
    }
    if (privateKey.test(part)) warnings.push({ line, kind: 'private-key' })
    if (warnings.length === 10) break
    if (hasCredential(part)) warnings.push({ line, kind: 'credential' })
    if (warnings.length === 10) break
  }
  return warnings
}

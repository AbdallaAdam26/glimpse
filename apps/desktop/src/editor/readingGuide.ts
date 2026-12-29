type Readme = { relativePath: string; text: string }
type Step = { relativePath: string; reason: string }
type Guide = { description?: string; steps: Step[] }

const readmeName = /^readme(?:\.(?:md|markdown|txt|rst))?$/i
const unsafe = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u
const section = /^#{1,6}\s+(?:about|overview|introduction|description)\s*$/i
const code = /^(?:npm|npx|pnpm|yarn|bun|cargo|pip|python3?|git|curl|sudo|docker|echo|bash|sh|rm|import|from .+ import|export|const|let|var|def|function|return)\s/i

function prose(text: string) {
  if (text.length > 180 || unsafe.test(text) || code.test(text)) return
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,，。!！?？:()'’"“”–—-]*$/u.test(text)) return
  if (/\w\(|\bwww\.|\b(?:password|secret|token|api key|javascript|data|file|https?)\s*:/i.test(text)) return
  const words = text.split(' ').filter(word => /\p{L}/u.test(word))
  if (words.length < 3 && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Hangul}]{5}/u.test(text)) return
  return text
}

function introduction(text: string) {
  const lines = text.slice(0, 8192).replace(/^\uFEFF/, '').split(/\r\n?|\n/, 65)
  let fence = ''
  let paragraph = ''
  let title = false
  for (let i = 0; i < lines.length; i++) {
    if (i === 64 || i === lines.length - 1 && text.length > 8192) return
    const raw = lines[i]
    const line = raw.trim()
    if (fence) {
      if (line === fence || fence.startsWith('<!--') && line.endsWith('-->')) fence = ''
      continue
    }
    if (!line) {
      if (paragraph) break
      continue
    }
    if (paragraph && /^(?:#|`{3}|~{3}|!|\[|<|[-*+] )/.test(line)) break
    const marker = line.match(/^`{3,}|^~{3,}/)
    if (i === 0 && line === '---') fence = line
    else if (marker) fence = marker[0]
    else if (line.startsWith('<!--')) fence = line.endsWith('-->') ? '' : '<!--'
    else if (line.startsWith('![') || line.startsWith('[![')) continue
    else if (/^#{1,6}\s/.test(line)) {
      if (!section.test(line) && (title || !line.startsWith('# '))) return
      title = true
    } else if (/^(?:={3,}|-{3,})$/.test(lines[i + 1]?.trim() ?? '')) {
      if (title && !section.test('# ' + line)) return
      title = true
      i++
    } else {
      if (/^(?:\t| {4})/.test(raw) || unsafe.test(raw)) return
      paragraph += (paragraph ? ' ' : '') + line
      if (paragraph.length > 180) return
    }
  }
  return prose(paragraph)
}

const maxPathLength = 512
const excluded = /^(?:node_modules|bower_components|vendors?|third[-_]?party|deps|pods|dist|build|out|target|coverage|generated|__generated__|gen|cache|tmp|venv|env|__pycache__|examples?|samples?|fixtures?|__fixtures__|mocks?|__mocks__|docs?|benchmarks?)$/i
const source = /^(.+)\.(?:[cm]?[jt]s|[jt]sx|py|go|rs|rb|java|kt|swift|cs|c|cpp|php)$/i
const entries = ['main', '__main__', 'index', 'cli', 'app']
const features = ['middleware', 'router', 'routes', 'handler', 'handlers', 'auth', 'session']

type PackageField = 'exports' | 'main' | 'module'

function suggestion(path: string, readme?: string, field?: PackageField) {
  if (!path || path.length > maxPathLength || unsafe.test(path) || /[\\:<>]/.test(path)) return
  const parts = path.split('/')
  if (parts.length > 64 || parts.some(p => !p || p.startsWith('.') || p.trim() !== p || p.endsWith('.'))) return
  const name = parts.pop()!.toLowerCase()
  if (!parts.length && readmeName.test(name)) {
    return { slot: 0, rank: path === readme ? 0 : name === 'readme.md' ? 1 : 2, reason: 'Hint · Root README' }
  }
  const stem = source.exec(name)?.[1]
  if (!stem || parts.some(p => excluded.test(p)) || /(?:^|[._-])(?:min|generated|gen|bundle|vendor|d)(?:[._-]|$)/.test(stem)) return
  const depth = parts.length
  if (/(?:^|[._-])(?:tests?|spec)(?:[._-]|$)/.test(stem)) {
    return { slot: 2, rank: 1000 + depth, reason: 'Hint · Test filename' }
  }
  if (parts.some(p => /^(?:tests?|__tests__|specs?)$/i.test(p))) return
  if (field && /\.(?:[cm]?[jt]s|[jt]sx)$/.test(name) &&
      /^[\p{L}\p{M}\p{N}_$./-]+$/u.test(path) &&
      !/(?:^|[./_-])(?:tests?|specs?|e2e|vendors?|generated|bundle|min)(?:[./_-]|$)/i.test(path)) {
    return { slot: 1, rank: -1, reason: 'From package.json · ' + field }
  }
  const entry = entries.indexOf(stem)
  if (entry >= 0) return { slot: 1, rank: depth * 10 + entry, reason: 'Hint · Possible entry point' }
  const feature = features.indexOf(stem)
  if (feature >= 0) return { slot: 2, rank: feature * 100 + depth, reason: 'Hint · Named ' + stem }
}

function packageEntry(paths: string[], candidates: [PackageField, string | undefined][]) {
  if (!paths.includes('package.json')) return
  for (const [field, value] of candidates) {
    if (typeof value !== 'string' || value.length > maxPathLength + 2) continue
    const relativePath = field === 'main' ? value.replace(/^\.\//, '') : value
    if (!paths.includes(relativePath)) continue
    const hint = suggestion(relativePath, undefined, field)
    if (hint?.rank === -1) return { relativePath, reason: hint.reason, rank: hint.rank }
  }
}

export function readingGuide(paths: string[], readme: Readme | null, packageMain?: string,
  packageModule?: string, packageExport?: string): Guide {
  const best: Array<Step & { rank: number }> = []
  const entry = packageEntry(paths, [['exports', packageExport], ['main', packageMain], ['module', packageModule]])
  if (entry) best[1] = entry
  for (const relativePath of paths) {
    if (relativePath === entry?.relativePath) continue
    const hint = suggestion(relativePath, readme?.relativePath)
    if (!hint) continue
    const current = best[hint.slot]
    if (!current || hint.rank < current.rank || hint.rank === current.rank && relativePath < current.relativePath) {
      best[hint.slot] = { relativePath, reason: hint.reason, rank: hint.rank }
    }
  }
  const steps = best.flatMap(({ relativePath, reason }) => ({ relativePath, reason }))
  const description = readme && readmeName.test(readme.relativePath) && introduction(readme.text)
  return description ? { description, steps } : { steps }
}

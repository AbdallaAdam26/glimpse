import type { Node } from './enclosing'
import { readingLanguage, supportsReading } from './languages'
import { visitSymbols } from './outline'
import { parseSource } from './parseModule'
import { matchesSymbolKind, type SymbolFilter } from './symbolFilter'
import { validQuery } from './textTarget'

type Match = { name: string, kind: string, line: number, column: number }
type Result = { matches: Match[], truncated: boolean }

function declaredName(node: Node, kind: string, name: string) {
  if (kind === 'namespace' && node.name !== 'String') return !name.includes('/')
  if (kind !== 'method' || !node.parent?.getChild('[')) return true
  return (node.name === 'String' || node.name === 'Number') &&
    node.prevSibling?.name === '[' && node.nextSibling?.name === ']'
}

function nameMatcher(query: string, ignoreCase: boolean, exactName: boolean) {
  if (!ignoreCase) return (name: string) => exactName ? name === query : name.includes(query)
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(exactName ? '^' + literal + '$' : literal, 'iu')
  return (name: string) => pattern.test(name)
}

export function workspaceSymbols(path: string, text: string, query: string,
  filter: SymbolFilter = 'all', ignoreCase = false, exactName = false): Result | null {
  if (typeof path !== 'string' || !supportsReading(path) || !validQuery(query) || query.includes('\0')) return null
  const matches: Match[] = []
  if (text === '') return { matches, truncated: false }
  const language = readingLanguage(path)
  const parsed = parseSource(text, 'language' in language ? language.language.parser : language.parser)
  if (!parsed || /[\uD800-\uDFFF]/u.test(parsed.source)) return null
  const matchesName = nameMatcher(query, ignoreCase, exactName)
  let truncated = false
  visitSymbols(parsed.doc, parsed.tree, ({ name, kind }, _from, _to, node) => {
    if (!matchesSymbolKind(kind, filter) || !matchesName(name) || !declaredName(node, kind, name)) return
    if (matches.length === 100 || !validQuery(name)) {
      truncated = true
      return
    }
    const row = parsed.doc.lineAt(node.from)
    matches.push({ name, kind, line: row.number, column: node.from - row.from + 1 })
  })
  return { matches, truncated }
}

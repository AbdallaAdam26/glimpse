export type SymbolFilter = 'all' | 'callable' | 'type' | 'other'

const types = new Set(['class', 'interface', 'enum', 'type', 'struct', 'trait', 'union'])

export function matchesSymbolKind(kind: string, filter: SymbolFilter) {
  if (filter === 'all') return true
  if (kind === 'function' || kind === 'method') return filter === 'callable'
  return filter === (types.has(kind) ? 'type' : 'other')
}

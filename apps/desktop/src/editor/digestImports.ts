import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import { digestEvidence } from './digestEvidence'
import { identifier } from './modulePaths'

type Imports = NonNullable<BlockContext['imports']>

export function digestImports(doc: Text, block: BlockContext, declaration: number) {
  const rows = block.imports ?? []
  const unavailable = { imports: [], partial: true }
  if (rows.length > 32 || !digestEvidence(doc, block, declaration)) return unavailable

  const bindings = new Map<string, Imports[number]>()
  for (const { specifier, imported, local, line } of rows) {
    if (!Number.isSafeInteger(line) || line < 1 || line > doc.lines ||
        typeof imported !== 'string' || !identifier.test(imported) ||
        typeof local !== 'string' || !identifier.test(local) ||
        typeof specifier !== 'string' || !specifier || specifier.length > 512 || /[\s\p{Cc}\p{Cf}\p{Cs}]/u.test(specifier)) return unavailable
    const previous = bindings.get(local)
    if (previous) {
      if (previous.specifier !== specifier || previous.imported !== imported || previous.line !== line) return unavailable
      continue
    }
    bindings.set(local, { specifier, imported, local, line })
  }
  return { imports: Array.from(bindings.values()).slice(0, 12), partial: bindings.size > 12 }
}

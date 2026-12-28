import type { BlockContext } from './blockContext'
import { directCallee, supportedCallScope } from './callers'
import { contextBindings } from './contextBindings'
import { peekReference, typeImport } from './contextImports'
import { describe } from './enclosing'
import { directExport } from './exports'
import { identifier, sourcePath } from './modulePaths'
import { parseModule } from './parseModule'
import { pythonCalls, pythonTarget } from './pythonWorkspaceCallers'
import { rustImportedCalls, rustTarget } from './rustWorkspaceCallers'

type Call = { specifier: string; local: string; line: number; column: number }
type Result = { calls: Call[]; partial: boolean }

function named(name: string) {
  return typeof name === 'string' && name !== 'default' && identifier.test(name)
}

export function namedExport(text: string, path: string, block: BlockContext): string | undefined {
  if (typeof path === 'string' && path.endsWith('.rs')) return rustTarget(text, path, block)
  if (typeof path === 'string' && path.endsWith('.py')) return pythonTarget(text, path, block)
  if (block?.kind !== 'function' || !named(block.name) || !/^export\b/.test(block.signature)) return
  const parsed = parseModule(text, path)
  if (!parsed) return
  const { tree, source, doc } = parsed
  const item = directExport(tree.topNode, source, block.name)
  if (!item || item.getChild('default')) return
  const declaration = item.getChild('FunctionDeclaration') ?? item.getChild('VariableDeclaration')
  const name = declaration?.getChild('VariableDefinition')
  if (!name) return
  const target = contextBindings(doc, tree).resolve(name)?.target
  const owner = target && describe(target)
  if (!owner || owner.start !== item.from || owner.end !== item.to ||
      doc.lineAt(owner.start).number !== block.line || doc.lineAt(owner.end - 1).number !== block.endLine) return
  const range = block.sourceRanges?.find(range => range.kind === 'block')
  if (range && (range.from !== owner.start || range.to !== owner.end)) return
  const signature = source.slice(owner.start, Math.min(owner.start + 320, owner.body.from))
    .replace(/[\uD800-\uDBFF]$/, '').trim()
  if (signature === block.signature) return block.name
}

export function importedCalls(text: string, relativePath: string, exported: string): Result {
  if (typeof relativePath === 'string' && relativePath.endsWith('.rs')) return rustImportedCalls(text, relativePath, exported)
  if (typeof relativePath === 'string' && relativePath.endsWith('.py')) return pythonCalls(text, relativePath, exported)
  const calls: Call[] = []
  if (!named(exported) || typeof relativePath !== 'string' || !sourcePath(relativePath.replace(/^\.\//, ''))) {
    return { calls, partial: true }
  }
  if (text === '') return { calls, partial: false }
  const parsed = parseModule(text, relativePath)
  if (!parsed) return { calls, partial: true }
  const { doc, tree, source } = parsed
  const imports = new Map<string, { specifier: string; from: number }>()
  let partial = false
  for (let item = tree.topNode.firstChild; item; item = item.nextSibling) {
    if (item.name !== 'ImportDeclaration') continue
    if (item.to - item.from > 8192) {
      partial = true
      continue
    }
    const group = item.getChild('ImportGroup')
    if (!group) continue
    for (const local of group.getChildren('VariableDefinition')) {
      if (typeImport(item, local)) continue
      const ref = peekReference(doc, item, local)
      if (ref?.imported === exported) imports.set(ref.local, { specifier: ref.specifier, from: local.from })
    }
  }
  if (!imports.size) return { calls, partial }
  const bindings = contextBindings(doc, tree)
  if (bindings.partial || bindings.unsafe || bindings.invalid) return { calls, partial: true }
  const cursor = tree.cursor()
  let checked = 0
  do {
    if (cursor.name !== 'CallExpression') continue
    const callee = directCallee(cursor.node)
    if (!callee || callee.to - callee.from > 128) continue
    const local = source.slice(callee.from, callee.to)
    const ref = imports.get(local)
    if (!ref) continue
    if (++checked > 512 || calls.length >= 128) return { calls, partial: true }
    if (!supportedCallScope(callee)) {
      partial = true
      continue
    }
    const binding = bindings.resolve(callee)
    if (!binding?.imported || binding.local.from !== ref.from) continue
    const line = doc.lineAt(callee.from)
    calls.push({ specifier: ref.specifier, local, line: line.number, column: callee.from - line.from + 1 })
  } while (cursor.next())
  return { calls, partial }
}

export function hasCallerSite(text: string, relativePath: string, site: Call & { exported: string }): boolean {
  const { calls } = importedCalls(text, relativePath, site.exported)
  return calls.some(call => call.specifier === site.specifier && call.local === site.local &&
    call.line === site.line && call.column === site.column)
}

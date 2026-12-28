import type { BlockContext } from './blockContext'
import { maxBlockLength } from './completeBlock'
import { matchesSnapshot } from './contextSnapshot'
import { parseSource } from './parseModule'
import { rustDirectCalls } from './rustBindings'
import { rustReader } from './rustLanguage'
import { rustDeclarations, rustExport, rustModuleFile, simpleRustName } from './rustModules'

export function rustTarget(text: string, path: string, block: BlockContext) {
  if (block?.kind !== 'function') return
  const file = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  const found = rustExport(text, file, block.name)
  if (!found || found.range.line !== block.line || found.range.endLine !== block.endLine ||
      !matchesSnapshot(block, path, found.doc)) return
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  const { node, doc } = found
  if (range && (range.from !== node.from || range.to !== node.to)) return
  const body = node.getChild('Block')!
  if (doc.sliceString(node.from, body.from).trim() === block.signature) return block.name
}

export function rustImportedCalls(text: string, path: string, exported: string) {
  const calls: { specifier: string, local: string, line: number, column: number }[] = []
  const file = rustModuleFile(path)
  if (!file || !['main.rs', 'lib.rs', 'mod.rs'].includes(file) ||
      typeof exported !== 'string' || !simpleRustName(exported) ||
      typeof text !== 'string' || text.length > maxBlockLength) return { calls, partial: true }
  if (!text) return { calls, partial: false }
  const parsed = parseSource(text, rustReader.parser)
  if (!parsed) return { calls, partial: true }
  const { doc, tree } = parsed
  const module = rustDeclarations(doc, tree)
  if (!module) return { calls, partial: true }
  const row = module.imports.get(exported)
  if (!row) return { calls, partial: false }
  const { specifier, local } = row
  let partial = false
  for (const fn of module.functions.values()) {
    const sites = rustDirectCalls(doc, fn, fn.getChild('BoundIdentifier')!, fn.getChild('Block')!)
    if (!sites) {
      partial = true
      continue
    }
    for (const site of sites) {
      if (doc.sliceString(site.from, site.to) !== local) continue
      if (calls.length === 128) return { calls, partial: true }
      const line = doc.lineAt(site.from)
      calls.push({ specifier, local, line: line.number, column: site.from - line.from + 1 })
    }
  }
  return { calls, partial }
}

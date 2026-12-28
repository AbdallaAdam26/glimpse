import { syntaxTree } from '@codemirror/language'
import type { EditorView } from '@codemirror/view'
import type { BlockContext } from './blockContext'
import { supportedCallScope } from './callers'
import { contextBindings } from './contextBindings'
import { contextReferences } from './contextReferences'
import { enclosing, isFunction, type Node } from './enclosing'
import { safeTree } from './functionReferences'
import { siblingReferences } from './pythonImports'
import { pythonTree } from './pythonStructure'
import { caretIdentifier } from './referenceHighlights'
import { rustTree } from './rustLanguage'
import { rustImports } from './rustModules'

type Item = NonNullable<BlockContext['imports']>[number]
export type OpenImport = (item: Item, signal: AbortSignal) => Promise<void>
export type PeekImport = (item: Item, signal: AbortSignal) =>
  Promise<{ relativePath: string, line: number, source: string, truncated: boolean } | null>

function ownerOf(token: Node) {
  const base = token.parent?.name === 'InstantiationExpression' ? token.parent : token
  const call = base.parent
  if (call?.name !== 'CallExpression' || call.firstChild?.from !== token.from ||
      base.nextSibling?.name !== 'ArgList') return
  let owner: Node | undefined
  for (let node = call.parent; node; node = node.parent) {
    if (['CallExpression', 'NewExpression', 'LambdaExpression', 'ClosureExpression', 'AsyncBlock',
      'ConstBlock', 'MacroInvocation', 'ParamList', 'Decorator', 'StaticBlock'].includes(node.name)) return
    if (node.name === 'FunctionItem' || node.name === 'FunctionDefinition' || isFunction(node)) {
      if (owner) return
      owner = node
    }
  }
  return owner
}

export function importAtCaret(view: EditorView, path: string): Item | undefined {
  const token = caretIdentifier(view)
  if (!token) return
  const owner = ownerOf(token)
  if (!owner) return
  const { doc } = view.state
  const tree = syntaxTree(view.state)
  if (!safeTree(doc, tree)) return
  const name = doc.sliceString(token.from, token.to)
  if (rustTree(tree)) {
    const file = path.split(/[\\/]/).at(-1)
    if (!file || !['main.rs', 'lib.rs', 'mod.rs'].includes(file) || owner.parent?.name !== 'SourceFile') return
    const id = owner.getChild('BoundIdentifier')
    const body = owner.getChild('Block')
    if (!id || !body || token.from < body.from) return
    const item = rustImports(doc, tree, owner, id, body)?.imports.find(row => row.local === name)
    if (item && item.specifier !== 'self::' + file.slice(0, -3)) return item
    return
  }
  if (pythonTree(tree)) {
    return siblingReferences(doc, tree, path)?.find(site =>
      site.owner?.from === owner.from && site.reference.from === token.from)?.row.item
  }
  const block = enclosing(tree, doc, token.from)
  if (!block?.name || block.fn.from !== owner.from || token.from < block.body.from || !supportedCallScope(token)) return
  const bindings = contextBindings(doc, tree)
  if (!bindings.resolve(token)?.imported) return
  return contextReferences(doc, block, bindings).imports.find(row => row.local === name)
}

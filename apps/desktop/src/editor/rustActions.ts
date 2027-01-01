import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'
import { nestedRustScope } from './rustFacts'

/** What one statement does, in the order it is written. */
export type RustAction = { line: number; endLine: number } & (
  | { kind: 'assert'; macro: string; source: string }
  | { kind: 'call'; callee: string; into?: string }
  | { kind: 'result'; source: string })
type Actions = { test: boolean; actions: RustAction[] }

const known = new WeakMap<BlockContext, Actions>()
const most = 64
// These only unwrap or relabel the result of the call before them.
const wrappers = new Set(['unwrap', 'expect', 'map_err', 'ok_or', 'ok_or_else', 'context', 'with_context', 'clone', 'to_owned'])

/** The call that does the work, without its arguments: `fs::write(&path, x).unwrap()` is `fs::write`. */
function work(doc: Text, node: Node | null): { name: string; plain: boolean } | undefined {
  for (let depth = 0; node && depth < 32; depth++) {
    if (node.name === 'TryExpression' || node.name === 'AwaitExpression') {
      node = node.firstChild
      continue
    }
    if (node.name !== 'CallExpression') return
    const callee = node.firstChild
    const method = callee?.name === 'FieldExpression' && callee.getChild('FieldIdentifier')
    if (callee && method && wrappers.has(doc.sliceString(method.from, method.to))) {
      node = callee.firstChild
      continue
    }
    if (!callee || callee.to - callee.from > 2000) return
    const name = chain(doc, callee)
    return name && /^[\w:.()]+$/.test(name) && name.length <= 60 ? { name, plain: callee.name === 'Identifier' } : undefined
  }
}

/** Method chains keep their names and lose their arguments. */
function chain(doc: Text, node: Node): string | undefined {
  if (node.name === 'Identifier' || node.name === 'ScopedIdentifier' || node.name === 'self') return doc.sliceString(node.from, node.to).replace(/\s+/g, '')
  if (node.name === 'GenericFunction') return node.firstChild ? chain(doc, node.firstChild) : undefined
  if (node.name === 'TryExpression' || node.name === 'AwaitExpression') return node.firstChild ? chain(doc, node.firstChild) : undefined
  if (node.name === 'CallExpression') {
    const callee = node.firstChild
    const method = callee?.name === 'FieldExpression' && callee.getChild('FieldIdentifier')
    if (callee?.firstChild && method && wrappers.has(doc.sliceString(method.from, method.to))) return chain(doc, callee.firstChild)
    const name = callee ? chain(doc, callee) : undefined
    return name && name + '()'
  }
  const field = node.name === 'FieldExpression' && node.getChild('FieldIdentifier')
  if (!field || !node.firstChild) return
  const owner = chain(doc, node.firstChild)
  return owner && owner + '.' + doc.sliceString(field.from, field.to)
}

/** Puts code on one line without touching the text inside quotes. */
function oneLine(source: string) {
  return source.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])'|\s+/g, part => part.trim() ? part : ' ')
}

function assertion(doc: Text, macro: Node): { macro: string; source: string } | undefined {
  const found = /^(assert(?:_eq|_ne)?)!\s*[([{]([\s\S]*)[)\]}]$/.exec(doc.sliceString(macro.from, Math.min(macro.to, macro.from + 600)).replace(/;$/, ''))
  return found ? { macro: found[1], source: oneLine(found[2]).replace(/,\s*$/, '').trim() } : undefined
}

const branching = new Set(['IfExpression', 'MatchExpression', 'ForExpression', 'WhileExpression', 'LoopExpression', 'Block', 'UnsafeBlock'])

export function rememberRustActions(block: BlockContext, doc: Text, root: Node, body: Node) {
  const actions: RustAction[] = []
  const lines = ({ from, to }: Node) => ({ line: doc.lineAt(from).number, endLine: doc.lineAt(to).number })
  body.cursor().iterate(ref => {
    if (actions.length >= most) return false
    const node = ref.node
    if (node.name === 'MacroInvocation') {
      const found = assertion(doc, node)
      if (found) actions.push({ kind: 'assert', ...lines(node), ...found })
      return false
    }
    if (nestedRustScope(node)) return false
    if (node.name === 'LetDeclaration') {
      const found = work(doc, node.getChild('=')?.nextSibling ?? null)
      const name = node.getChild('BoundIdentifier')
      if (found && !found.plain) {
        actions.push({ kind: 'call', ...lines(node), callee: found.name, ...(name && { into: doc.sliceString(name.from, name.to) }) })
      }
    }
    if (node.name === 'ExpressionStatement' && node.firstChild) {
      const value = node.firstChild
      const last = node.parent?.from === body.from && node.nextSibling?.name === '}' && !node.getChild(';')
      if (last && !branching.has(value.name) && value.name !== 'ReturnExpression' && value.name !== 'MacroInvocation') {
        const source = oneLine(doc.sliceString(value.from, Math.min(value.to, value.from + 300)))
        actions.push({ kind: 'result', ...lines(value), source })
        return
      }
      const found = work(doc, value)
      if (found && !found.plain) actions.push({ kind: 'call', ...lines(node), callee: found.name })
    }
  })
  const attributes = root.name === 'AttributeItem' ? doc.sliceString(root.from, Math.min(root.to, root.from + 400)).split(/\bfn\b/)[0] : ''
  known.set(block, { test: /#\[\s*(?:\w+::)*test\b/.test(attributes), actions })
}

export function rustActions(block: BlockContext): Actions {
  return known.get(block) ?? { test: false, actions: [] }
}

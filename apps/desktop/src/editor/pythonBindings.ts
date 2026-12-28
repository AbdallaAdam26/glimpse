import type { Text } from '@codemirror/state'
import type { Node, Tree } from './enclosing'

const keywords = new Set(('False None True and as assert async await break class continue def del elif else except finally ' +
  'for from global if import in is lambda nonlocal not or pass raise return try while with yield').split(' '))

export function simplePythonName(name: string) {
  return typeof name === 'string' && /^[A-Za-z_]\w{0,127}$/.test(name) && !keywords.has(name)
}

function role(name: Node, generators: Map<number, boolean>, active?: Node) {
  let child = name
  let binding = false
  let depth = 0
  let read = !!active && name.from >= active.from && name.to <= active.to
  for (let parent = name.parent; parent; child = parent, parent = parent.parent) {
    if (++depth > 128) return 'binding'
    const kind = parent.name
    if (kind === 'ScopeStatement') return 'binding'
    if (kind === 'FunctionDefinition' || kind === 'ClassDefinition') {
      if (child === name) binding = true
      else if (!active || active.from < parent.from || active.to > parent.to) return
      else if (child.name !== 'Body') read = false
    }
    if (kind === 'LambdaExpression' || kind.endsWith('ComprehensionExpression')) read = false
    if (kind === 'TypeDef' || kind === 'Decorator' || kind.endsWith('Pattern')) read = false
    if (read && kind === 'ArgList') {
      if (!generators.has(parent.from)) generators.set(parent.from, !!parent.getChild('for'))
      if (generators.get(parent.from) || child === name && child.nextSibling?.name === 'AssignOp') read = false
    }
    if (kind === 'ImportStatement' || kind === 'TypeParam' || kind === 'CapturePattern') binding = true
    if (kind === 'ParamList' && child === name) binding = true
    if (kind === 'DeleteStatement' || kind === 'TypeDefinition') binding = true
    if ((kind === 'AssignStatement' || kind === 'UpdateStatement' || kind === 'NamedExpression') &&
        (child === name || ['TupleExpression', 'ArrayExpression', 'ParenthesizedExpression'].includes(child.name)) &&
        (child.nextSibling?.name === 'AssignOp' ||
          child.prevSibling?.name !== 'AssignOp' && child.prevSibling?.name !== 'UpdateOp')) binding = true
    if (kind === 'ForStatement' && child.name !== 'Body' && child.prevSibling?.name !== 'in') binding = true
    if ((kind === 'TryStatement' || kind === 'WithStatement' || kind === 'AsPattern') &&
        child.prevSibling?.name === 'as') binding = true
  }
  return binding ? 'binding' : read ? 'read' : undefined
}

export function pythonNames(doc: Text, tree: Tree, candidates: Map<string, number>, active?: Node) {
  const used = new Set<string>()
  const blocked = new Set<string>()
  if (!candidates.size || tree.length !== doc.length || doc.length > 256000) return
  if (/[\0\uD800-\uDFFF]/u.test(doc.toString())) return
  const imports = active && new Set(candidates.values())
  const generators = new Map<number, boolean>()
  let roots = 0
  for (let root = tree.topNode.firstChild; root; root = root.nextSibling) {
    if (++roots > 4096 || root.name !== 'Comment' && doc.lineAt(root.from).from !== root.from) return
  }
  const cursor = tree.cursor()
  let count = 0, checks = 0
  do {
    if (++count > 50000 || cursor.type.isError) return
    if (cursor.name === 'ImportStatement' && cursor.node.getChild('*')) return
    if (cursor.name !== 'VariableName') continue
    if (cursor.to - cursor.from > 256) return
    const raw = doc.sliceString(cursor.from, cursor.to)
    const name = raw.normalize('NFKC')
    const allowed = candidates.get(name)
    if (allowed === undefined || cursor.from === allowed) continue
    if (++checks > 1024) return
    const parent = cursor.node.parent
    if (parent?.name === 'ImportStatement' && imports?.has(parent.lastChild!.from)) continue
    const use = role(cursor.node, generators, active)
    if (use === 'binding') blocked.add(name)
    if (use === 'read' && raw === name) used.add(name)
  } while (cursor.next())
  return { used, blocked }
}

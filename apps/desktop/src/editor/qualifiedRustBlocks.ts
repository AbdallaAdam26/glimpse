import type { Text } from '@codemirror/state'
import type { Node, Tree } from './enclosing'
import { rustKey, validRustFunction, visitRustScopes } from './rustNoteSymbols'

type Scope = { key: string, item: Node, parent?: Scope, invalid: boolean }

function directMember(root: Node, parent?: Scope) {
  let container = root.parent
  if (container?.name === 'DeclarationList' && container.parent?.name === 'ImplItem') {
    const impl = container.parent
    container = impl.parent?.name === 'AttributeItem' ? impl.parent.parent : impl.parent
  }
  if (!parent) return container?.name === 'SourceFile'
  return (container?.name === 'Block' || container?.name === 'DeclarationList') &&
    container.parent?.from === parent.item.from
}

export function qualifiedRustBlocks(doc: Text, tree: Tree) {
  if (tree.length !== doc.length || /[\uD800-\uDFFF]/u.test(doc.toString())) return null
  const cursor = tree.cursor()
  do {
    if (cursor.name === 'FunctionItem' && !validRustFunction(doc, cursor.node)) return null
  } while (cursor.next())

  const stack: Scope[] = []
  const seen = new Map<string, Scope>()
  let remaining = 4096
  visitRustScopes(doc, tree, (name, root, item, unsupported) => {
    if (--remaining < 0) return
    while (stack.length && stack.at(-1)!.item.to <= root.from) stack.pop()
    const parent = stack.at(-1)
    const key = (parent?.key ?? '') + '/' + item.name + ':' + name
    if (key.length > 1024 || stack.length >= 64) {
      remaining = -1
      return
    }
    const normalized = rustKey(key)
    const prior = seen.get(normalized)
    const scope = { key, item, parent, invalid: unsupported || !!prior || !directMember(root, parent) }
    if (prior) prior.invalid = true
    else seen.set(normalized, scope)
    stack.push(scope)
  })
  if (remaining < 0) return null

  const blocks = new Map<string, Node>()
  for (const scope of seen.values()) {
    if (scope.parent?.invalid) scope.invalid = true
    if (!scope.invalid && scope.item.name === 'FunctionItem' && scope.item.getChild('Block')) {
      blocks.set(scope.key, scope.item)
    }
  }
  return blocks
}

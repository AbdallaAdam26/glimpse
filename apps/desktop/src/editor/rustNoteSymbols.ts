import type { Text } from '@codemirror/state'
import type { Node, Tree } from './enclosing'
import { visitRust } from './rustStructure'

export function validRustFunction(doc: Text, item: Node) {
  const name = item.getChild('BoundIdentifier')
  if (!name || !/^(?:r#)?[_\p{XID_Start}]\p{XID_Continue}*$/u.test(doc.sliceString(name.from, name.to))) return false
  if (item.getChild('Block')) return true
  const parent = item.parent?.name === 'AttributeItem' ? item.parent.parent : item.parent
  return parent?.name === 'ForeignDeclarationList' || parent?.parent?.name === 'TraitItem'
}

function implName(doc: Text, impl: Node) {
  const types = impl.getChildren('Type')
  if (types.length !== (impl.getChild('for') ? 2 : 1)) return
  const names: string[] = []
  for (const type of types) {
    if (type.to - type.from > 256 || !['TypeIdentifier', 'ScopedTypeIdentifier', 'GenericType'].includes(type.name)) return
    const text = doc.sliceString(type.from, type.to)
    if (!/^[\p{XID_Continue}#:<>, '\t\n]+$/u.test(text)) return
    names.push(text.replace(/\s+/g, ''))
  }
  return names.length === 2 ? '<' + names[1] + ' as ' + names[0] + '>' : names[0]
}

export function visitRustScopes(doc: Text, tree: Tree, add: (
  name: string, from: number, to: number, line: number, end: number, unsupported: boolean,
) => void) {
  const owners = new Map<number, string | undefined>()
  visitRust(doc, tree, (id, kind, _, to, item) => {
    if (!['function', 'method', 'module', 'trait'].includes(kind)) return
    const root = item.parent?.name === 'AttributeItem' ? item.parent : item
    const owner = root.parent?.parent
    let name = doc.sliceString(id.from, id.to)
    let unsupported = false
    if (kind === 'method' && owner?.name === 'ImplItem') {
      if (!owners.has(owner.from)) owners.set(owner.from, implName(doc, owner))
      const target = owners.get(owner.from)
      unsupported = !target
      name = (target ?? 'impl') + '.' + name
    }
    if (kind === 'module') name = 'mod ' + name
    if (kind === 'trait') name = 'trait ' + name
    add(name, root.from, to, doc.lineAt(root.from).number, doc.lineAt(to - 1).number, unsupported)
  })
}

export function rustKey(path: string) {
  return path.replaceAll('r#', '').normalize('NFC')
}

export function duplicateRustLines(doc: Text, lines: string[], blocked: Set<number>) {
  const seen = new Map<string, Map<string, number>>()
  let number = 0
  for (const row of doc.iterLines()) {
    number++
    if (!row.trim()) continue
    const path = lines[number]
    let rows = seen.get(path)
    if (!rows) seen.set(path, rows = new Map())
    const previous = rows.get(row)
    if (previous) {
      blocked.add(previous)
      blocked.add(number)
    } else rows.set(row, number)
  }
}

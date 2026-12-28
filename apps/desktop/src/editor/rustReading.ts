import { foldNodeProp } from '@codemirror/language'
import type { EditorState, Text } from '@codemirror/state'
import type { Node, Tree } from './enclosing'
import { lineGaps, type PreviewLines } from './preview'
import { visitRust } from './rustStructure'

type Fold = (from: number, to: number) => void

function itemBody(item: Node) {
  return item.name === 'FunctionItem' ? item.getChild('Block')
    : item.getChild('FieldDeclarationList') ?? item.getChild('EnumVariantList')
}

export function rustRegion(state: EditorState, start: Node) {
  for (let node: Node | null = start; node; node = node.parent) {
    const body = node.name.endsWith('Item') ? itemBody(node) ?? node.getChild('DeclarationList') : node
    if (!body || body.lastChild?.type.isError) continue
    const fold = body.type.prop(foldNodeProp)
    if (fold) return fold(body, state)
  }
  return null
}

function documentation(doc: Text, item: Node, fold: Fold) {
  const root = item.parent?.name === 'AttributeItem' ? item.parent : item
  const comment = root.prevSibling
  if (!comment || root.from - comment.from > 2048) return
  const text = doc.sliceString(comment.from, comment.to)
  if (comment.name === 'BlockComment' && /^\/\*\*[^*/]/.test(text) && text.endsWith('*/')) {
    fold(comment.from, comment.to)
  }
  let first = comment.to
  for (let node: Node | null = comment; node?.name === 'LineComment'; node = node.prevSibling) {
    if (comment.to - node.from > 2048 || !/^\/\/\/(?!\/)/.test(doc.sliceString(node.from, node.from + 4))) break
    if (first !== comment.to && doc.lineAt(first).number !== doc.lineAt(node.to).number + 1) break
    first = node.from
  }
  if (first < comment.to) fold(first, comment.to)
}

function preview(doc: Text, body: Node, fold: Fold, limit: PreviewLines) {
  const first = doc.lineAt(body.from).number
  const last = doc.lineAt(body.to - 1).number
  if (last - first <= limit + 1) return
  const lines: number[] = []
  let guard, operation, result
  for (let child = body.firstChild; child; child = child.nextSibling) {
    if (child.name.endsWith('Comment')) continue
    const line = doc.lineAt(child.from).number
    if (line <= first || line >= last) continue
    if (lines.length < limit && lines.at(-1) !== line) lines.push(line)
    const expression = child.name === 'ExpressionStatement' ? child.firstChild : child
    if (expression?.name === 'IfExpression' || expression?.name === 'MatchExpression') guard ??= line
    if (expression?.name === 'ReturnExpression' ||
        child.name === 'ExpressionStatement' && child.lastChild?.name !== ';') result = line
    if (child.getChild('CallExpression') || child.getChild('TryExpression') || child.getChild('AwaitExpression')) {
      operation ??= line
    }
  }
  for (const gap of lineGaps(doc, first, last, [guard, operation, result, ...lines], limit)) fold(gap.from, gap.to)
}

export function rustReading(doc: Text, tree: Tree, level: 2 | 3, fold: Fold, limit: PreviewLines, parsed = 0) {
  let covered = 0
  visitRust(doc, tree, (_, _kind, from, to, item) => {
    if (to <= parsed || from < covered) return
    documentation(doc, item, fold)
    const body = itemBody(item)
    if (!body || body.firstChild?.name !== '{' || body.lastChild?.name !== '}') return
    covered = to
    if (level === 2) fold(body.from + 1, body.to - 1)
    else preview(doc, body, fold, limit)
  })
}

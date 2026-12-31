import type { BlockContext } from '../editor/blockContext'
import type { Node } from '../editor/enclosing'
import { identifier } from '../editor/modulePaths'
import { parseModule } from '../editor/parseModule'
import { sliceSource } from '../editor/sourceRanges'

type Comparison = {
  kind: 'comparison'
  left: string
  operator: '>' | '>=' | '<' | '<='
  right: number | string
  lines: number[]
}

export type ExampleModel = Comparison | {
  kind: 'expiry'
  lookup: string
  args: string[]
  lines: number[]
}

export function compare(operator: Comparison['operator'], value: number, limit: number) {
  switch (operator) {
    case '>': return value > limit
    case '>=': return value >= limit
    case '<': return value < limit
    case '<=': return value <= limit
  }
}

// Recognize a small set of complete functions. Never run a user function or assume
// the lookup succeeded. The example supplies its own simulated lookup result.
export function exampleFor(path: string, text: string, block: BlockContext): ExampleModel | undefined {
  if (block.partial || block.rangesPartial || block.kind !== 'function') return
  const range = block.sourceRanges?.find(r => r.kind === 'block')
  if (!range || range.to - range.from > 4000 || range.line !== block.line || range.endLine !== block.endLine) return
  const parsed = parseModule(sliceSource(text, range), path)
  if (!parsed) return
  const { doc, source, tree } = parsed
  const extract = (node: Node) => source.slice(node.from, node.to)
  const line = (node: Node) => block.line + doc.lineAt(node.from).number - 1
  const top = tree.topNode.firstChild
  if (!top || top.nextSibling) return
  const fn = top.name === 'ExportDeclaration' ? top.getChild('FunctionDeclaration') : top
  if (!fn || fn.name !== 'FunctionDeclaration' || fn.firstChild?.name !== 'function' || fn.getChild('Star')) return
  const params = fn.getChild('ParamList')
  const body = fn.getChild('Block')
  if (!params || !body) return
  const names = params.getChildren('VariableDefinition').map(extract)
  if (names.some(name => !identifier.test(name)) || new Set(names).size !== names.length) return
  for (let n = params.firstChild; n; n = n.nextSibling) {
    if (!['(', ')', ',', 'VariableDefinition', 'TypeAnnotation'].includes(n.name)) return
  }
  const statements: Node[] = []
  for (let n = body.firstChild; n; n = n.nextSibling) {
    if (n.name !== '{' && n.name !== '}' && !n.name.endsWith('Comment')) statements.push(n)
  }
  const last = statements.at(-1)
  if (!last || last.name !== 'ReturnStatement') return
  const expression = last.getChild('BinaryExpression')
  const left = expression?.firstChild
  const right = expression?.lastChild
  const op = expression?.getChild('CompareOp')
  if (!left || !right || !op || left.name !== 'VariableName') return
  const operator = extract(op)
  if (operator !== '>' && operator !== '>=' && operator !== '<' && operator !== '<=') return
  if (statements.length === 1) {
    if (!names.includes(extract(left)) || params.getChildren('TypeAnnotation').some(n => !/^:\s*number$/.test(extract(n)))) return
    const operand = extract(right)
    const variable = right.name === 'VariableName' && names.includes(operand) && operand !== extract(left)
    const literal = right.name === 'Number' && /^(0|[1-9]\d{0,5})$/.test(operand)
    if (!variable && !literal) return
    return {kind: 'comparison', left: extract(left), operator, right: literal ? Number(operand) : operand, lines: [line(last)]}
  }

  if (statements.length !== 6 || !names.includes(extract(right)) || operator !== '>') return
  const [lookup, object, property, assignment, numeric] = statements
  const call = lookup.getChild('CallExpression')
  const target = call?.firstChild
  const args = call?.getChild('ArgList')?.getChildren('VariableName').map(extract)
  if (!target || target.name !== 'VariableName' || !args || args.length !== 2 || !args.every(arg => names.includes(arg))) return
  const record = lookup.getChild('VariableDefinition')
  const expiry = assignment.getChild('VariableDefinition')
  if (!record || !expiry || extract(expiry) !== extract(left)) return
  const r = extract(record), e = extract(expiry)
  if (!identifier.test(r) || !identifier.test(e) || new Set([...names,r,e]).size !== names.length + 2) return
  // Keep token boundaries so e.g. "typeof record" cannot match "typeofrecord".
  function tokens(root: Node) {
    const parts: string[] = []
    const cursor = root.cursor()
    do {
      if (!cursor.node.firstChild && cursor.name !== ';') {
        const token = extract(cursor.node)
        parts.push(cursor.name === 'String' ? '"' + token.slice(1, -1) + '"' : token)
      }
    } while (cursor.next() && cursor.from < root.to)
    return parts.join(' ')
  }
  if (tokens(lookup) !== `const ${r} = ${extract(target)} ( ${args.join(' , ')} )` ||
      tokens(object) !== `if ( ! ${r} || typeof ${r} !== "object" ) return false` ||
      tokens(property) !== `if ( ! ( "expiresAt" in ${r} ) ) return false` ||
      tokens(assignment) !== `const ${e} = ${r} . expiresAt` ||
      tokens(numeric) !== `if ( typeof ${e} !== "number" ) return false`) return
  return {kind:'expiry', lookup:extract(target), args, lines:[lookup, object, numeric, last].map(line)}
}

import { parseSource } from '../../editor/parseModule'
import type { BlockContext } from '../../editor/blockContext'
import { isFunction, type Node } from '../../editor/enclosing'
import { readingLanguage } from '../../editor/languages'
import { sliceSource } from '../../editor/sourceRanges'

type Site = { label: string; line: number }
type Binding = Site & { uses: Site[] }

// Syntactic links, not simulated execution. Only trace unambiguous declarations
// in the current function. Unknown bindings and nested closures stay unlinked.
export function dataUses(path: string, text: string, block: BlockContext): Binding[] {
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  if (!range || range.to - range.from > 32_000) return []
  const language = readingLanguage(path)
  const parser = ('language' in language ? language.language : language).parser
  const snippet = sliceSource(text, range)
  // JS methods cannot be parsed as standalone function declarations.
  const parsed = parseSource(snippet, parser) ?? (block.kind === 'method' && parseSource('class Scope { ' + snippet + ' }', parser))
  if (!parsed) return []
  const { tree, doc, source } = parsed
  const bindings = new Map<string, Binding>()
  const ambiguous = new Set<string>()
  let root: Node | undefined
  const nameOf = (node: Node) => source.slice(node.from, node.to)
  const location = (pos: number) => range.line + doc.lineAt(pos).number - 1
  tree.iterate({ enter(ref) {
    const node = ref.node
    if (isFunction(node) || ['FunctionDefinition', 'FunctionItem', 'ClosureExpression', 'LambdaExpression'].includes(node.name)) {
      if (root) return false
      root = node
    }
    if (!root || node.from >= root.to || !node.parent) return
    const parent = node.parent
    if (['TypeDef', 'TypeAnnotation', 'ClassDeclaration', 'ClassDefinition'].includes(node.name)) return false
    if (!['VariableName', 'VariableDefinition', 'Identifier', 'BoundIdentifier'].includes(node.name)) return
    const name = nameOf(node)
    const arg = parent.name === 'Parameter' ||
      (parent.name === 'ParamList' && (node.name === 'VariableDefinition' || node.name === 'VariableName' && node.prevSibling?.name !== 'AssignOp'))
    const pyBinding = parent.name === 'AssignStatement' && parent.firstChild?.from === node.from && node.nextSibling?.name === 'AssignOp'
    const definition = ['VariableDefinition', 'BoundIdentifier'].includes(node.name)
    if (definition || pyBinding || arg) {
      if (parent.from === root.from && parent.name === root.name) return
      const topLevel = parent.parent?.parent?.from === root.from && ['Body', 'Block'].includes(parent.parent?.name ?? '')
      if (bindings.has(name) || (!arg && (!topLevel || (!pyBinding && !['VariableDeclaration','LetDeclaration'].includes(parent.name))))) {
        ambiguous.add(name)
        return
      }
      if (bindings.size >= 32) return
      bindings.set(name, {
        label: arg ? name + ' · input' : nameOf(parent).split('\n')[0].slice(0, 100),
        line: location(node.from), uses: [],
      })
      return
    }
    if (['AssignmentExpression','UpdateExpression','PostfixExpression'].includes(parent.name) &&
        parent.firstChild?.from === node.from) ambiguous.add(name)
    const origin = bindings.get(name)
    if (!origin || origin.uses.length >= 5) return
    const line = location(node.from)
    if (origin.uses.at(-1)?.line === line) return
    const label = doc.lineAt(node.from).text.trim().slice(0, 100)
    origin.uses.push({ label, line })
  } })
  if (!root) return []
  return [...bindings].filter(([name, binding]) => !ambiguous.has(name) && binding.uses.length).map(([, binding]) => binding)
}

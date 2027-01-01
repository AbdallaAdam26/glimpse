import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import { addCaller, callerExcerpts, type CallerSites } from './callerSites'
import { completeBlock } from './completeBlock'
import { declarations, type Declaration } from './declarations'
import type { Node, Tree } from './enclosing'
import type { Translated } from './moreLanguages'
import type { Shape } from './shape'
import { builtIn, translate } from './translate'

/** A function from a translated language, ready for the drawings and the written steps. */
export type Translation = {
  language: Translated
  source: string
  body: Shape
  /** Parameter names, each with its type. */
  params: Map<string, string>
  /** Where those names are written. */
  names: Array<{ from: number; to: number }>
  /** The same, with the fields of the class around it. */
  types: Map<string, string>
  /** Go and Java only allow real yes/no values in a condition. C also takes anything that isn't zero. */
  strict: boolean | 'zero'
}

const translations = new WeakMap<BlockContext, Translation>()

export function translationOf(block: BlockContext | null) {
  return block ? translations.get(block) : undefined
}

type Callable = Declaration & { body: Node }
type Links = { source: string; functions: Callable[]; targets: Map<number, Callable>; incoming: Map<Callable, CallerSites> }
const links = new WeakMap<Tree, Links>()

const callNames = /^(?:CallExpr|CallExpression|MethodInvocation)$/

/** The name a call uses, when it can only mean a function in this same file. */
function calledName(call: Node, text: (node: Node) => string, receiver?: string) {
  const method = call.getChild('MethodName')
  const callee = method ? text({ from: call.from, to: method.to } as Node) : call.firstChild ? text(call.firstChild) : ''
  const own = new RegExp('^(?:(?:this|self|static|\\$this' + (receiver ? '|' + receiver : '') + ')(?:\\.|->|::))?(\\w+)$').exec(callee)
  return own && { name: own[1], through: callee !== own[1] }
}

function linked(doc: Text, tree: Tree, language: Translated): Links {
  const cached = links.get(tree)
  if (cached) return cached
  const source = doc.toString()
  const text = (node: Node) => source.slice(node.from, node.to)
  const functions = declarations(tree, language, text).filter((item): item is Callable => !!item.body)
  const names = new Map<string, Callable[]>()
  for (const item of functions) {
    const name = text(item.name).split('::').at(-1)!
    names.set(name, [...names.get(name) ?? [], item])
  }
  const result: Links = { source, functions, targets: new Map(), incoming: new Map() }
  for (const from of functions) {
    const receiver = language === 'go' && from.kind === 'method' ? /^func\s*\(\s*(\w+)\s/.exec(text(from.node))?.[1] : undefined
    from.body.cursor().iterate(ref => {
      if (!callNames.test(ref.name)) return
      const used = calledName(ref.node, text, receiver)
      // Two functions with one name, or a method reached by its bare name in Go or PHP, leave room for doubt.
      const matches = ((used && names.get(used.name)) ?? []).filter(item => used!.through || language === 'java' || language === 'c'
        ? !item.owner || item.owner === from.owner : item.kind === 'function')
      if (matches.length !== 1) return
      const [to] = matches
      result.targets.set(ref.from, to)
      if (to === from) return
      const entry = result.incoming.get(to) ?? { callers: [], partial: false }
      addCaller(entry, doc, text(from.name), ref.from)
      result.incoming.set(to, entry)
    })
  }
  links.set(tree, result)
  return result
}

export function translatedAt(doc: Text, tree: Tree, language: Translated, head: number) {
  const line = doc.lineAt(head)
  const pos = Math.max(head, line.from + Math.max(0, line.text.search(/\S/)))
  // The last one that starts before the caret is the innermost.
  return linked(doc, tree, language).functions.filter(({ outer, node }) => Math.min(outer.from, node.from) <= pos && pos <= node.to).at(-1)
}

function parameterTypes(list: Node | null | undefined, text: (node: Node) => string, spots: Translation['names']) {
  const types = new Map<string, string>()
  for (let item = list?.firstChild; item; item = item.nextSibling) {
    if (!/Parameter|Declaration$/.test(item.name)) continue
    const names = item.getChildren('DefName')
    if (names.length) {
      for (const name of names) if (text(name) !== '_' && spots.push({ from: name.from, to: name.to })) types.set(text(name), text({ from: names.at(-1)!.to, to: item.to } as Node).trim())
      continue
    }
    let name: Node | null = item.getChild('Definition') ?? item.getChild('VariableName') ?? item.getChild('VariableDeclarator')?.getChild('Definition') ??
      item.getChild('Identifier')
    for (let at: Node | null = item, depth = 0; !name && at && depth < 8; depth++) {
      let inner: Node | null = at.firstChild
      while (inner && !inner.name.endsWith('Declarator')) inner = inner.nextSibling
      at = inner
      name = at?.getChild('Identifier') ?? null
    }
    if (name) spots.push({ from: name.from, to: name.to })
    if (name) types.set(text(name), text({ from: item.from, to: name.from } as Node).replace(/\b(?:final|const|private|public|protected|readonly)\s+|@\w+\s+/g, '').trim())
  }
  return types
}

/** A method's class says what its fields hold, which tells a lookup from any other call. */
function fieldTypes(fn: Node, text: (node: Node) => string) {
  const types = new Map<string, string>()
  for (let item = fn.parent?.name === 'ClassBody' ? fn.parent.firstChild : null; item; item = item.nextSibling) {
    if (item.name !== 'FieldDeclaration') continue
    const kind = item.getChild('GenericType') ?? item.getChild('TypeName')
    for (const each of kind ? item.getChildren('VariableDeclarator') : []) {
      const name = each.getChild('Definition')
      if (name) for (const way of ['', 'this.']) types.set(way + text(name), text(kind!))
    }
  }
  return types
}

/** The comment right above a declaration, without its decoration. */
function documentation(doc: Text, { outer }: Declaration, text: (node: Node) => string) {
  const lines: string[] = []
  let below = outer.from
  for (let note = outer.prevSibling; note?.name.endsWith('Comment'); note = note.prevSibling) {
    const gap = doc.lineAt(below).number - doc.lineAt(note.to).number
    const row = doc.lineAt(note.from)
    if (gap > 1 || doc.sliceString(row.from, note.from).trim()) break
    lines.unshift(text(note).replace(/^\/\*+!?|\*+\/$/g, '').replace(/^[ \t]*(?:\/\/+!?|\*|#) ?/gm, ''))
    if (!/^\/\/|^#/.test(text(note))) break
    below = note.from
  }
  return lines.filter(line => !/^(?:go:|nolint|export )/.test(line)).join('\n').replace(/\{@\w+\s+([^{}]*)\}/g, '$1').replace(/<\/?[a-z]+\d?\s*\/?>/gi, ' ')
    .replace(/^\s*[@\\](?:brief|short)\s+/m, '').replace(/^\s*[@\\]\w+[^]*$/m, '').trim()
}

const maxFacts = 48

export function translatedContext(doc: Text, tree: Tree, language: Translated, fn: Declaration & { body: Node }, revision: number): BlockContext | null {
  if (!completeBlock(fn.node)) return null
  const { source, targets, incoming } = linked(doc, tree, language)
  const text = (node: { from: number; to: number }) => source.slice(node.from, node.to)
  const name = text(fn.name)
  const signature = text({ from: fn.node.from, to: fn.body.from }).trim()
  const names: Translation['names'] = []
  const params = parameterTypes(fn.params, text, names)
  const fails = language === 'go' && /\berror\s*\)?$/.test(signature)
  const body = translate(fn.body, text, { setup: fn.node.getChild('FieldInitializerList'), language, fails, params: [...params.keys()] })
  const facts: BlockContext['facts'] = []
  let partial = false
  const visit = (node: Shape) => {
    const kind = node.name === 'CallExpression' ? 'call' : node.name === 'ThrowStatement' ? 'throw' : undefined
    const at = node.name === 'CallExpression' ? node.firstChild : node
    if (kind && at && !builtIn.test(text(at))) {
      if (facts.length === maxFacts) partial = true
      else {
        const target = targets.get(node.from)
        facts.push({ kind, label: text(at).slice(0, 100), line: doc.lineAt(node.from).number,
          ...(kind === 'call' && target && { targetLine: doc.lineAt(target.node.from).number, targetOffset: target.name.from }) })
      }
    }
    for (let child = node.firstChild; child; child = child.nextSibling) visit(child)
  }
  visit(body)
  const notes = documentation(doc, fn, text)
  const callers = incoming.get(fn as Callable)
  const result: BlockContext = {
    name, kind: fn.kind, line: doc.lineAt(fn.node.from).number, endLine: doc.lineAt(fn.node.to - 1).number,
    signature: signature.slice(0, 320), revision, facts, partial: partial || !!callers?.partial || signature.length > 320,
    ...(notes && { documentation: notes.slice(0, 800) }),
    ...(callers && { callers: callerExcerpts(doc, callers) }),
  }
  translations.set(result, { language, source, body, params, names, types: new Map([...fieldTypes(fn.node, text), ...params]), strict: language === 'c' ? 'zero' : language !== 'php' })
  return result
}

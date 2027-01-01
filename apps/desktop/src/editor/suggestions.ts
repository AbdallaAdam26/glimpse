import type { Text } from '@codemirror/state'
import { classes, climb, container, definitions, languageOf, pick, type Definition, type Language, type Tree } from './definition'
import type { Node } from './enclosing'

/** A name to finish a word with, and a few words on what it is. */
export type Suggestion = { label: string; about: string; boost?: number }
export type Suggestions = {
  from: number
  options: Suggestion[]
  /** Another file whose names belong here too. */
  file?: { specifier: string }
}

// Short words are quicker to type than to pick, so they are left out.
const js = 'async await break case catch class const continue default delete else export extends finally function import instanceof return static super switch this throw typeof while yield true false null undefined'
const c = 'break case char const continue default double else enum extern float long return short signed sizeof static struct switch typedef union unsigned void while'
const keywords: Record<Language, string> = {
  js,
  python: 'assert async await break class continue elif else except finally from global import lambda nonlocal pass raise return while with yield True False None self',
  rust: 'async await break const continue crate else enum false impl loop match move return self Self static struct super trait true type unsafe where while',
  go: 'break case chan const continue default defer else fallthrough func goto import interface package range return select struct switch type string bool error true false',
  java: 'abstract boolean break case catch class const continue default double else enum extends final finally float implements import instanceof interface long native package private protected public return static super switch synchronized this throw throws transient true false null void volatile while',
  c,
  php: 'abstract array break case catch class clone const continue default echo else elseif extends final finally foreach function global implements include instanceof interface namespace private protected public require return static switch throw trait true false null while yield',
}
const typescript = ' abstract any boolean declare enum implements interface keyof namespace never number object private protected public readonly string type unknown void'
const cpp = ' auto bool catch class constexpr delete explicit false friend inline namespace nullptr operator private protected public template this throw true typename using virtual'

const written = /^(?:\w*Comment|\w*String\w*|Char\w*|CharLiteral|RegExp|TextBlock|Heredoc|JSXText|JSXAttributeValue|Text|Number|Integer|Float)$/

function sort(tree: Tree, item: Definition): string {
  const { source } = item
  if (source) return source.kind === 'import' ? 'from ' + source.specifier : 'imported'
  const node: Node = tree.resolveInner(item.from, 1)
  let parent = node.parent
  while (parent && /^(?:Pointer|Reference|Array|Init|Parenthesized)Declarator$/.test(parent.name)) parent = parent.parent
  const around = parent?.name ?? ''
  if (/Param/.test(around)) return 'parameter'
  if (/Function|Method|Constructor/.test(around) || node.nextSibling?.nextSibling?.name === 'ArrowFunction') return item.member ? 'method' : 'function'
  if (classes.test(around) || /^Type/.test(around)) return 'type'
  return item.member ? 'property' : 'value'
}

/** Names that finish the word at a position, taken from what the file really has there. */
export function suggestionsAt(doc: Text, tree: Tree, pos: number, path: string, asked = false): Suggestions | null {
  const language = languageOf(path, tree)
  if (!language) return null
  const line = doc.lineAt(pos)
  const before = line.text.slice(0, pos - line.from)
  const word = /[\w$]*$/.exec(before)![0]
  const from = pos - word.length
  const node = tree.resolveInner(pos, -1)
  if (/^\d/.test(word) || written.test(node.name) || /^\s*#/.test(before) && language === 'c') return null

  const text = (at: Node) => doc.sliceString(at.from, at.to)
  const index = definitions(doc, tree, language)
  const found = new Map<string, Suggestion>()
  const add = (label: string, about: string, boost?: number) => { if (!found.has(label)) found.set(label, { label, about, boost }) }
  const result = (file?: Suggestions['file']): Suggestions | null => {
    found.delete('')
    // Once the whole word is there, Enter should start a new line again.
    if (!asked && found.has(word)) return null
    return found.size || file ? { from, options: [...found.values()], file } : null
  }

  const importing = language === 'js' ? climb(node, at => at.name === 'ImportGroup') ?? (node.name === 'ImportGroup' ? node : undefined) : undefined
  if (importing) {
    const literal = importing.parent?.getChild('String')
    return literal ? result({ specifier: text(literal).slice(1, -1) }) : null
  }
  const pythonFrom = language === 'python' && /^\s*from\s+(\.\w+)\s+import\b(?!.*\bas\s+\w*$)/.exec(before)?.[1]
  if (pythonFrom) return result({ specifier: pythonFrom })

  const member = /([\w$]+)?\s*(\?\.|\.|->|::)\s*$/.exec(before.slice(0, before.length - word.length))
  if (member && !(member[2] === '.' && /\.\.\s*$/.test(before.slice(0, from - line.from)))) {
    const object = member[1]
    if (!object || !/^[A-Za-z_$]/.test(object)) return null
    const own = /^(?:this|self|cls|\$this|Self|static)$/.test(object)
    const around = own && (node.name.endsWith('Body') || classes.test(node.name) ? node : climb(node, at => classes.test(at.name) || at.name === 'ImplItem'))
    const receiver = language === 'go' ? climb(node, at => at.name === 'MethodDecl')?.getChild('Parameters') : undefined
    const mine = own || !!receiver && new RegExp('^\\(\\s*' + object + '\\b').test(text(receiver))
    const owner = mine ? container(language, node, text) : object
    for (const list of index.values()) for (const item of list) {
      if (item.member && owner && item.owner === owner && item.from !== from) add(item.name, sort(tree, item), 1)
    }
    const source = pick(index.get(object) ?? [], from, node, language)?.source
    if (source?.kind === 'import' && source.imported === null) return result({ specifier: source.specifier })
    // What the object is can't be known here, but what the file already does with it can.
    const begin = around ? around.from : 0
    const nearby = doc.sliceString(begin, around ? around.to : doc.length)
    const uses = new RegExp('(?<![\\w$.])' + object.replace(/\$/g, '\\$') + '(?:\\?\\.|\\.|->|::)\\s*([A-Za-z_]\\w*)', 'g')
    for (const use of nearby.matchAll(uses)) {
      const at = begin + use.index + use[0].length - use[1].length
      if (at !== from) add(use[1], mine ? 'used in this type' : 'used on ' + object)
    }
    return result()
  }

  if (!asked && word.length < 2) return null
  for (const list of index.values()) {
    // This is a new name being made up, not one to finish.
    if (list.some(item => item.from === from && item.to >= pos && !item.source)) return null
    const open = list.filter(item => item.from !== from && (!item.member || language === 'java' || language === 'c' && /^(?:this)?$/.test(item.owner ?? '')))
    const item = pick(open, from, node, language)
    if (item) add(item.name, sort(tree, item), /^(?:Script|SourceFile|Program|Template)$/.test(item.scope.name) ? 1 : 2)
  }
  const reserved = keywords[language] + (language === 'js' && /\.[cm]?tsx?$/i.test(path) ? typescript : language === 'c' && !/\.c$/i.test(path) ? cpp : '')
  for (const name of reserved.split(' ')) if (name.startsWith(word)) add(name, '', -1)
  return result()
}

/** Every name other files can import from this one. */
export function exportedNames(doc: Text, tree: Tree, path: string): string[] {
  const language = languageOf(path, tree)
  if (language !== 'js' && language !== 'python') return []
  const own = [...definitions(doc, tree, language).values()].flat()
    .filter(item => !item.member && !item.source && item.scope.name === 'Script')
  if (language === 'python') return [...new Set(own.map(({ name }) => name))].filter(name => !name.startsWith('_'))

  const names = new Set<string>()
  for (const statement of tree.topNode.getChildren('ExportDeclaration')) {
    if (statement.getChild('default')) continue
    const group = statement.getChild('ExportGroup')
    if (group) {
      const list = doc.sliceString(group.from + 1, group.to).replace(/\/\*[^]*?\*\/|\/\/.*|\}$/g, '')
      for (const item of list.split(',')) {
        const [, name, renamed] = /^\s*(?:type\s+(?!as\b))?([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(item) ?? []
        if (name) names.add(renamed ?? name)
      }
    } else if (statement.getChild('Star')) {
      const name = statement.getChild('VariableName')
      if (name) names.add(doc.sliceString(name.from, name.to))
    } else {
      for (const item of own) if (item.from >= statement.from && item.to <= statement.to) names.add(item.name)
    }
  }
  names.delete('default')
  return [...names]
}

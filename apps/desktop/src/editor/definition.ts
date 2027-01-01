import { syntaxTree } from '@codemirror/language'
import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { isPython, isRust, supportsAnalysis } from './languages'
import { translatedReader, translatedLanguage, type Translated } from './moreLanguages'

export type Tree = ReturnType<typeof syntaxTree>
export type Language = 'js' | 'python' | 'rust' | Translated
type Span = { from: number; to: number }

/** A name in the code, and where to look for what it stands for. */
export type Found = Span & { name: string } & (
  | { kind: 'here'; at: number }
  | { kind: 'import'; specifier: string; imported: string | null }
  | { kind: 'file'; ending: string }
  /** Another file in the folder, found by looking for a definition with this name. */
  | { kind: 'elsewhere'; owner?: string; within?: string }
)

export type Definition = Span & {
  name: string
  scope: Span & { name: string }
  /** Reached through its object, as in `this.save()`. */
  member: boolean
  owner?: string
  /** Where the name starts to count, in languages where a later line can reuse it. */
  since: number
  source?: Omit<Extract<Found, { kind: 'import' }>, keyof Span | 'name'> | { kind: 'elsewhere'; within?: string; original?: string }
}

const scopes: Record<Language, RegExp> = {
  js: /^(?:Script|Block|FunctionDeclaration|FunctionExpression|ArrowFunction|MethodDeclaration|Property|For\w*Statement|CatchClause|Class\w+|SwitchBody|TypeAliasDeclaration|InterfaceDeclaration|NamespaceDeclaration)$/,
  python: /^(?:Script|FunctionDefinition|ClassDefinition|LambdaExpression|\w*Comprehension\w*)$/,
  rust: /^(?:SourceFile|Block|FunctionItem|ClosureExpression|MatchArm|ForExpression|IfExpression|WhileExpression|ImplItem|TraitItem|DeclarationList)$/,
  go: /^(?:SourceFile|Block|FunctionDecl|MethodDecl|FunctionLiteral|IfStatement|ForStatement|SwitchStatement|TypeSwitchStatement|SelectStatement|Case)$/,
  java: /^(?:Program|Block|ConstructorBody|MethodDeclaration|ConstructorDeclaration|LambdaExpression|\w*ForStatement|CatchClause|TryWithResourcesStatement|\w+Body)$/,
  c: /^(?:Program|CompoundStatement|FunctionDefinition|ForStatement|ForRangeLoop|LambdaExpression|CatchClause|FieldDeclarationList|DeclarationList|TemplateDeclaration)$/,
  php: /^(?:Template|FunctionDefinition|MethodDeclaration|FunctionExpression|ArrowFunction|DeclarationList)$/,
}
/** A function's or class's own name counts in the code around it, not inside. */
const naming = /(?:Declaration|Definition|Item|Decl)$/
const named = /^(?:VariableName|TypeName|JSXIdentifier|PropertyName|PrivatePropertyName|Identifier|TypeIdentifier|FieldIdentifier|FieldName|Name|DefName|Definition|VariableDefinition|TypeDefinition|BoundIdentifier|ScopeIdentifier)$/
export const classes = /^(?:Class|Struct|Union|Enum|Trait|Interface|Record)(?:Declaration|Definition|Specifier|Expression|Item)$/
/** Later lines can give the same name to something else. */
const ordered = new Set<Language>(['rust', 'go', 'c'])

export function languageOf(path: string, tree: Tree): Language | undefined {
  if (isPython(path)) return 'python'
  if (isRust(path)) return 'rust'
  if (supportsAnalysis(path)) return 'js'
  return translatedReader(path) && translatedLanguage(tree)
}

function previous(node: Node | null, name: string) {
  for (let at = node?.prevSibling; at; at = at.prevSibling) if (at.name === name) return at
}

export function climb(node: Node, match: (node: Node) => boolean) {
  for (let at = node.parent; at; at = at.parent) if (match(at)) return at
}

function bindsPython(node: Node) {
  let child = node
  for (let parent = node.parent; parent; child = parent, parent = parent.parent) {
    switch (parent.name) {
      case 'TupleExpression': case 'ArrayExpression': case 'ParenthesizedExpression': continue
      case 'FunctionDefinition': case 'ClassDefinition': return child.prevSibling?.name === 'def' || child.prevSibling?.name === 'class'
      case 'ParamList': return child.prevSibling?.name !== 'AssignOp'
      case 'AssignStatement': {
        // Every name before the last equals sign is being set.
        for (let next = child.nextSibling; next; next = next.nextSibling) if (next.name === 'AssignOp') return true
        return false
      }
      case 'NamedExpression': return child.nextSibling?.name === 'AssignOp'
      case 'ForStatement': return !previous(child, 'in')
      case 'WithStatement': case 'TryStatement': return child.prevSibling?.name === 'as'
      case 'ImportStatement': return !!previous(child, 'import') && child.nextSibling?.name !== 'as' && child.nextSibling?.name !== '.'
      default: return parent.name.includes('Comprehension') && !!previous(child, 'for') && child.nextSibling?.name === 'in'
    }
  }
  return false
}

/** C wraps a name in everything that changes its type. The name is always what comes first. */
function bindsC(node: Node) {
  let child = node
  for (let parent = node.parent; parent; child = parent, parent = parent.parent) {
    if (parent.name.endsWith('Declarator')) {
      if (parent.name !== 'PointerDeclarator' && parent.name !== 'ReferenceDeclarator' && parent.firstChild?.from !== child.from) return false
      continue
    }
    if (parent.name === 'FunctionDefinition') return child.name.endsWith('Declarator')
    // A promise that a function exists somewhere is not the function.
    if (parent.name === 'Declaration') return child.name !== 'FunctionDeclarator' && parent.firstChild?.from !== child.from
    return ['ParameterDeclaration', 'OptionalParameterDeclaration', 'FieldDeclaration', 'ForRangeLoop'].includes(parent.name) &&
      child.name !== 'FunctionDeclarator' && parent.firstChild?.from !== child.from
  }
  return false
}

function binds(language: Language, node: Node, text: (node: Node) => string): boolean {
  const { name, parent } = node
  if (!parent) return false
  switch (language) {
    case 'js': return name === 'VariableDefinition' || name === 'TypeDefinition' ||
      (name === 'PropertyDefinition' || name === 'PrivatePropertyDefinition') &&
      (parent.name === 'MethodDeclaration' || parent.name === 'PropertyDeclaration')
    case 'python': return name === 'VariableName' && bindsPython(node)
    case 'rust': return name === 'BoundIdentifier' ||
      name === 'TypeIdentifier' && (/^(?:Struct|Enum|Union|Trait|Type)Item$/.test(parent.name) && parent.getChild('TypeIdentifier')?.from === node.from ||
        parent.name === 'TypeParamList')
    case 'go': return name === 'DefName' && parent.name !== 'PackageClause' || name === 'FieldName' && parent.name === 'MethodDecl'
    case 'java': return name === 'Definition'
    case 'c':
      if (name === 'TypeIdentifier') return classes.test(parent.name) && parent.lastChild!.name.endsWith('List') || parent.name === 'TypeDefinition' && parent.getChildren('TypeIdentifier').at(-1)?.from === node.from
      if (parent.name === 'PreprocDirective') return name === 'Identifier' && /define/.test(text(parent).slice(0, 12)) && !previous(node, 'Identifier')
      return (name === 'Identifier' || name === 'FieldIdentifier') && (parent.name === 'Enumerator' || bindsC(node))
    case 'php':
      if (name === 'Name') return naming.test(parent.name) && parent.getChild('Name')?.from === node.from && !/Namespace|Use/.test(parent.name)
      if (name !== 'VariableName') return false
      return parent.name === 'Parameter' || parent.name === 'AssignmentExpression' && parent.firstChild?.from === node.from ||
        (parent.name === 'ForSpec' || parent.name === 'Pair') && !!climbAs(node) || parent.name === 'UseList'
  }
}

/** Whether a PHP name comes after `as` in a loop. */
function climbAs(node: Node) {
  return previous(node, 'as') ?? (node.parent?.name === 'Pair' && node.parent.parent?.name === 'ForSpec' ? previous(node.parent, 'as') : undefined)
}

export function container(language: Language, node: Node, text: (node: Node) => string): string | undefined {
  if (language === 'go') {
    const receiver = climb(node, at => at.name === 'MethodDecl')?.getChild('Parameters')
    return receiver ? /(\w+)(?:\[[^\]]*\])?\s*\)$/.exec(text(receiver))?.[1] : undefined
  }
  const around = climb(node, at => classes.test(at.name) || at.name === 'ImplItem')
  if (!around) return
  const name = around.name === 'ImplItem' ? around.getChildren('TypeIdentifier').at(-1) ??
    around.getChildren('GenericType').at(-1)?.getChild('TypeIdentifier')
    : around.getChild('VariableDefinition') ?? around.getChild('VariableName') ?? around.getChild('Definition') ??
      around.getChild('TypeIdentifier') ?? around.getChild('Name')
  return name ? text(name) : undefined
}

function jsImport(node: Node, text: (node: Node) => string): Definition['source'] {
  const declaration = climb(node, at => at.name === 'ImportDeclaration')
  const literal = declaration?.getChild('String')
  if (!literal) return
  const specifier = text(literal).slice(1, -1)
  if (node.parent?.name !== 'ImportGroup') return { kind: 'import', specifier, imported: previous(node, 'Star') ? null : 'default' }
  const original = node.prevSibling?.name === 'as' ? node.prevSibling.prevSibling : node
  return { kind: 'import', specifier, imported: text(original ?? node) }
}

function pythonImport(node: Node, text: (node: Node) => string): Definition['source'] {
  const statement = node.parent!
  const original = node.prevSibling?.name === 'as' ? text(node.prevSibling.prevSibling!) : text(node)
  const from = /^from\s+([\w.]+)\s+import\b/.exec(text(statement))?.[1]
  if (!from) return { kind: 'elsewhere', within: original + '.py', original: '' }
  if (/^\.\w+$/.test(from)) return { kind: 'import', specifier: from, imported: original }
  const module = from.split('.').at(-1)
  return module ? { kind: 'elsewhere', within: module + '.py', original } : { kind: 'elsewhere', within: original + '.py', original: '' }
}

const indexes = new WeakMap<Tree, Map<string, Definition[]>>()

/** Every name the file gives to something, and the part of the file where that name counts. */
export function definitions(doc: Text, tree: Tree, language: Language): Map<string, Definition[]> {
  const cached = indexes.get(tree)
  if (cached) return cached
  const index = new Map<string, Definition[]>()
  const text = (node: Node) => doc.sliceString(node.from, node.to)
  const candidate = /^(?:\w*Definition|VariableName|BoundIdentifier|TypeIdentifier|DefName|FieldName|Identifier|FieldIdentifier|Name)$/
  tree.iterate({ enter(ref) {
    if (!candidate.test(ref.name) || ref.to === ref.from || ref.to - ref.from > 128) return
    const node = ref.node
    if (!binds(language, node, text)) return
    let at = node.parent!
    let inside = false
    const own = at
    if (scopes[language].test(at.name) && naming.test(at.name)) at = at.parent ?? at
    while (at.parent && !(scopes[language].test(at.name) && (language !== 'c' || at.name !== 'FunctionDefinition' || inside))) {
      if (at.name === 'ParameterList' || at.name === 'CompoundStatement') inside = true
      at = at.parent
    }
    const method = language === 'rust' ? own.name === 'FunctionItem' && !!climb(own, up => up.name === 'ImplItem' || up.name === 'TraitItem')
      : language === 'go' ? node.name === 'FieldName'
      : language === 'js' ? node.name.startsWith('P')
      : language === 'php' ? own.name === 'MethodDeclaration'
      : language === 'python' ? own.name === 'FunctionDefinition' && at.name === 'ClassDefinition'
      : language === 'java' ? at.name.endsWith('Body') && at.name !== 'ConstructorBody'
      : at.name === 'FieldDeclarationList'
    const statement = ordered.has(language) ? climb(node, up => /^(?:LetDeclaration|VarDecl|Declaration)$/.test(up.name) || up.name === at.name) : undefined
    const name = text(node)
    const source = own.name === 'ImportGroup' || own.name === 'ImportDeclaration' ? jsImport(node, text)
      : own.name === 'ImportStatement' ? pythonImport(node, text)
      : language === 'rust' && climb(node, up => up.name === 'UseDeclaration')
        ? { kind: 'elsewhere' as const, original: own.name === 'UseAsClause' ? text(own.firstChild!).split('::').at(-1) : name } : undefined
    const list = index.get(name) ?? []
    list.push({
      name, from: node.from, to: node.to, scope: { from: at.from, to: at.to, name: at.name }, member: method, source,
      owner: method ? container(language, node, text) : undefined,
      since: statement && statement.name !== at.name ? statement.to : 0,
    })
    index.set(name, list)
  } })
  indexes.set(tree, index)
  return index
}

export function pick(list: Definition[], pos: number, node: Node, language: Language) {
  const near = list.filter(({ scope, since }) => scope.from <= pos && pos <= scope.to && since <= pos &&
    // Names in a Python class are not visible inside its methods.
    !(scope.name === 'ClassDefinition' && climb(node, at => at.name === 'FunctionDefinition' && at.from > scope.from)))
  const size = Math.min(...near.map(({ scope }) => scope.to - scope.from))
  const closest = near.filter(({ scope }) => scope.to - scope.from === size)
  const latest = ordered.has(language) ? closest.filter(item => item.since > 0).at(-1) : undefined
  return latest ?? closest[0]
}

/** Works out what the name at a position stands for. Nothing is returned when that can't be known. */
export function definitionAt(doc: Text, tree: Tree, pos: number, path: string): Found | null {
  const known = languageOf(path, tree)
  if (!known) return null
  const language: Language = known
  const text = (node: Node) => doc.sliceString(node.from, node.to)
  const right = tree.resolveInner(pos, 1)
  const node: Node = named.test(right.name) || right.name === 'String' ? right : tree.resolveInner(pos, -1)
  const span = { from: node.from, to: node.to }
  const parent = node.parent
  if (!parent || node.to - node.from > 512) return null

  if (node.name === 'String') {
    const value = text(node).slice(1, -1)
    if (language === 'js' && /^(?:Import|Export)Declaration$/.test(parent.name)) return { ...span, name: value, kind: 'import', specifier: value, imported: null }
    if (language === 'c' && /^#\s*include/.test(text(parent))) return { ...span, name: value, kind: 'file', ending: value.replace(/^(?:\.{1,2}\/)+/, '') }
    return null
  }
  if (!named.test(node.name) || node.name === 'JSXIdentifier' && !/^[A-Z]/.test(text(node))) return null

  const name = text(node)
  const index = definitions(doc, tree, language)
  const list = index.get(name) ?? []
  const here = (found: Definition | undefined): Found | null => {
    if (!found) return null
    const { source } = found
    if (source?.kind === 'import') return { ...span, name, ...source }
    if (source) return source.original === '' ? { ...span, name, kind: 'file', ending: source.within! }
      : { ...span, name: source.original ?? name, kind: 'elsewhere', within: source.within }
    return found.from === node.from ? null : { ...span, name, kind: 'here', at: found.from }
  }
  const own = list.find(item => item.from === node.from)
  if (own) return here(own)

  const elsewhere = (owner?: string, within?: string): Found => ({ ...span, name, kind: 'elsewhere', owner, within })
  const mine = (owner = container(language, node, text)) =>
    here(list.find(item => item.member && item.owner === owner && (language === 'rust' || language === 'go' || item.scope.from <= pos && pos <= item.scope.to)))
  const ofType = (owner: string) => mine(owner) ?? here(list.find(item => item.member && item.owner === owner)) ?? elsewhere(owner)
  const first = parent.firstChild!

  switch (parent.name) {
    case 'MemberExpression': {
      if (first.from === node.from) break
      const object = text(first)
      if (language === 'js') {
        if (object === 'this') return mine()
        const source = first.name === 'VariableName' ? pick(index.get(object) ?? [], node.from, node, language)?.source : undefined
        return source?.kind === 'import' && source.imported === null ? { ...span, name, ...source, imported: name } : null
      }
      if (object === (language === 'php' ? '$this' : 'self') || language === 'python' && object === 'cls') return mine()
      const module = language === 'python' ? pick(index.get(object) ?? [], node.from, node, language)?.source : undefined
      return module?.kind === 'elsewhere' && module.original === '' ? elsewhere(undefined, module.within) : null
    }
    case 'FieldExpression': return first.from === node.from ? pickBare() : /^(?:self|this)$/.test(text(first)) ? mine() : null
    case 'FieldAccess': return first.name === 'this' ? mine() : first.from === node.from ? pickBare() : null
    case 'SelectorExpr': {
      if (first.from === node.from) break
      const object = text(first)
      const receiver = climb(node, at => at.name === 'MethodDecl')?.getChild('Parameters')
      if (receiver && new RegExp('^\\(\\s*' + object.replace(/\W/g, '') + '\\b').test(text(receiver))) return mine()
      if (first.name !== 'VariableName' || pick((index.get(object) ?? []).filter(item => item.scope.name !== 'SourceFile'), node.from, node, language)) return null
      const imported = new RegExp('(?:\\b' + object.replace(/\W/g, '') + '\\s+"([^"\\n]+)"|"((?:[^"\\n]*/)?' + object.replace(/\W/g, '') + ')")')
        .exec(doc.sliceString(0, Math.min(doc.length, 20_000)))
      const folder = (imported?.[1] ?? imported?.[2])?.split('/').at(-1)
      return folder ? elsewhere(undefined, folder + '/') : null
    }
    case 'MethodName': {
      const object = parent.prevSibling?.name === '.' ? parent.prevSibling.prevSibling : parent.prevSibling
      if (!object) return here(pick(list, node.from, node, language)) ?? mine()
      return object.name === 'this' ? mine() : /^[A-Z]\w*$/.test(text(object)) ? ofType(text(object)) : null
    }
    case 'ScopedIdentifier':
    case 'ScopedTypeIdentifier': {
      if (language === 'c') return null
      if (parent.lastChild?.from !== node.from) break
      const before = text(parent).split('::').at(-2) ?? ''
      if (before === 'Self') return mine()
      return /^[A-Z]/.test(before) ? ofType(before) : elsewhere()
    }
    case 'ClassMemberName': {
      const type = parent.parent?.firstChild
      return !type || type.name !== 'Name' ? null : /^(?:self|static)$/.test(text(type)) ? mine() : ofType(text(type))
    }
  }
  return pickBare()

  function pickBare(): Found | null {
    const visible = list.filter(item => !item.member || language === 'java' || language === 'c')
    const found = pick(visible, node.from, node, language)
    if (found) return here(found)
    if (language === 'js' || language === 'python') return null
    const called = /^(?:CallExpression|CallExpr)$/.test(parent!.name) && parent!.firstChild?.from === node.from
    const typed = /^(?:TypeName|TypeIdentifier)$/.test(node.name) || language === 'php' && node.name === 'Name' && parent!.name !== 'NamespaceDefinition'
    return called || typed ? elsewhere() : null
  }
}

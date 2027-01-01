import type { BlockContext } from '../editor/blockContext'
import { enclosing } from '../editor/enclosing'
import { parseModule } from '../editor/parseModule'
import type { Shape as Node } from '../editor/shape'
import { translationOf } from '../editor/translatedContext'
import { answer, code, condition, split, type Truth } from './plain'

/**
 * What the panel draws for a block, read from its syntax. Every step has to be understood:
 * a picture that leaves something out would mislead, so anything unfamiliar gives no picture.
 */
export type Tone = 1 | 2 | 3 | 4 | 5
/** One place in the code where a colored name appears. */
export type Mark = { from: number; to: number; tone: Tone }
export type Case = { at: 'lookup' | 'object' | 'compare'; label: string;
  /** What holds when this check passes. */
  good: string; text: string; line: number; field?: string; wrong?: string }
export type Comparison = {
  left: string; right: string; operator: string; time: boolean; line: number
  /** The side the reader can move, and the fixed value of the other side when the code has one. */
  moves: 'left' | 'right'; fixed?: number
  /** What happens when it holds and when it doesn't. */
  yes: string; no: string
}
export type Field = { name: string; alias?: string; compared?: boolean }
export type Scene = {
  kind: 'scene'
  lookup?: { list: string; key: string; literal: boolean; result: string; by?: string; line: number }
  object?: { name: string; fields: Field[]; line: number }
  compare?: Comparison
  cases: Case[]
  end: { text: string; line: number }
}
export type Row = {
  stop: number; about?: string; ends: 'left' | 'failed' | 'through'; line: number; halts?: boolean
  /** What has to hold for this to happen, when it isn't simply what's left over. */
  when?: string
  does: string
}
export type Tracks = {
  kind: 'tracks'
  gates: number
  rows: Row[]
  /** Set when the rows are turns of a loop, rather than different ways one call can go. */
  loop?: { item: string; named: boolean; before?: string; list?: string; into?: string; line: number }
  end?: { text: string; line: number }
}
export type Picture = (Scene | Tracks) & { tones: Record<string, Tone>; marks: Mark[] }

const maxGates = 5

function unwrap(node: Node | null): Node | null {
  while (node && (node.name === 'ParenthesizedExpression' || node.name === 'AwaitExpression' ||
    node.name === 'BinaryExpression' && (node.getChild('as') || node.getChild('satisfies')))) {
    node = node.getChild('Expression')
  }
  return node
}

function expressions(node: Node) {
  const found: Node[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) if (child.type.is('Expression')) found.push(child)
  return found
}

const time = /(?:^\$?now$|now\(\)$|time|date|expir|deadline|until|[a-z]At$|_at$)/i
const span = /timeout|elapsed|duration|lifetime|runtime|times$/i
const lists = /(?:map|cache|store|index|registry|lookup|table|dict|by[A-Z]\w*)$/i
const finds = /^(?:get|read|find|load|lookup|fetch|peek)(?=[A-Z_]|$)/
const simplePath = /^[A-Za-z_$][\w$]*(?:(?:\??(?:\.|->)|::)[A-Za-z_$][\w$]*)*$/
/** A field of something: `session.expiresAt`, or `session->expiresAt` in C and PHP. */
const memberOf = /^([\w$]+)\??(?:\.|->)([\w$]+)$/
const mapped = /^(?:Readonly)?(?:Weak)?(?:Map|Record)\b|^map\[|^(?:(?:Concurrent|Linked)?Hash|Concurrent|Sorted|Tree|Enum)Map\b/

function short(text: string, limit = 64) {
  const flat = text.replace(/\/\*[^]*?\*\/|\/\/[^\n"'`]*\n/g, ' ').replace(/\s+/g, ' ').trim()
  return flat.length > limit ? flat.slice(0, limit - 1).trimEnd() + '…' : flat
}

/** A condition in words, or where to find it when it's too tangled to read in a sentence. */
function said(test: string, line: number, rust: Truth = false) {
  const source = test.replace(/\s+/g, ' ').trim()
  const tangled = source.length > 90 || /\/[^/ ]+\/[a-z]*\.(?:test|exec)|[^=!<>]=[^=>]|=>/.test(source)
  const words = tangled ? undefined : condition(source, rust)
  return words ?? (tangled || source.length > 48 ? 'the check on line ' + line + ' passes' : code(source) + ' is true')
}

export function reader(source: string, strict: Truth = false) {
  const text = (node: Node) => source.slice(node.from, node.to)
  const line = (node: Node) => {
    let count = 1
    for (let at = source.indexOf('\n'); at >= 0 && at < node.from; at = source.indexOf('\n', at + 1)) count++
    return count
  }
  const lastLine = (node: Node) => line({ from: Math.max(node.from, node.to - 1) } as Node)

  function result(node: Node | null) {
    if (!node) return 'stops here'
    const value = unwrap(node)!
    if (value.name === 'NoError') return 'finishes without an error'
    if (/^void\b/.test(text(value))) return 'answers nothing'
    if (/^JSX/.test(value.name)) {
      const tag = /^<([\w.]+)/.exec(text(value))?.[1]
      return tag ? 'shows ' + code('<' + tag + '>') : 'shows what’s inside'
    }
    if (value.name === 'ArrowFunction' || value.name === 'FunctionExpression') return 'answers a new function'
    if (value.name === 'ObjectExpression' && text(value).length > 64) return 'answers a new object'
    return 'answers ' + answer(short(text(value)))
  }

  function thrown(node: Node | null) {
    const message = node && /\(\s*(["'`])((?:(?!\1)[^\\\n])+)\1\s*[,)]/.exec(text(node))?.[2].replace(/\$\{[^{}]*\}|%[+#]?[a-z]/g, '…')
    return 'stops with an error' + (message ? ': “' + short(message) + '”' : node ? ': ' + code(short(text(node))) : '')
  }

  type Exit = { kind: 'return' | 'throw' | 'next' | 'stop'; text: string; line: number }

  function exit(node: Node): Exit | undefined {
    if (node.name === 'ReturnStatement') return { kind: 'return', text: result(expressions(node)[0] ?? null), line: line(node) }
    if (node.name === 'ThrowStatement') return { kind: 'throw', text: thrown(expressions(node)[0] ?? null), line: line(node) }
    if (node.getChild('Label')) return
    if (node.name === 'ContinueStatement') return { kind: 'next', text: 'skips to the next one', line: line(node) }
    if (node.name === 'BreakStatement') return { kind: 'stop', text: 'ends the loop', line: line(node) }
  }

  /** The name of what a call runs. */
  function called(value: Node) {
    const callee = value.firstChild && short(text(value.firstChild), 40)
    return callee ? simplePath.test(callee) ? callee : /(?:\.|->|::)([\w$]+)$/.exec(text(value.firstChild!))?.[1] : undefined
  }

  /** What a plain statement does, or undefined when it's more than one plain step. */
  function action(node: Node): string | null | undefined {
    if (node.name === 'VariableDeclaration') return null
    if (node.name === 'TypeAliasDeclaration') return null
    if (node.name === 'AddStatement') return 'adds to ' + code(text(node.firstChild!))
    if (node.name === 'DeferStatement' || node.name === 'GoStatement') {
      const value = node.getChild('CallExpression')
      const name = value && called(value)
      return name ? node.name === 'GoStatement' ? 'starts ' + code(name) + ' without waiting' : 'runs ' + code(name) + ' at the very end' : undefined
    }
    if (node.name !== 'ExpressionStatement') return
    const value = unwrap(expressions(node)[0])
    if (value?.name === 'CallExpression') {
      const method = called(value)
      return method && 'runs ' + code(method)
    }
    if (value?.name === 'AssignmentExpression' || value?.name === 'PostfixExpression') {
      const target = value.firstChild && short(text(value.firstChild), 40)
      return target ? 'changes ' + code(target) : undefined
    }
    // Something like `ready && start()` is a choice, so it can't be passed over.
    return value?.name === 'String' ? null : undefined
  }

  function statements(block: Node) {
    const found: Node[] = []
    for (let child = block.firstChild; child; child = child.nextSibling) {
      if (!/^[{};]$/.test(child.name) && !/Comment$/.test(child.name)) found.push(child)
    }
    return found
  }

  /** An `if` that always leaves, with nothing but plain steps before it does. */
  function guard(node: Node): { test: Node; exit: Exit } | undefined {
    if (node.name !== 'IfStatement' || node.getChild('else')) return
    const wrapped = node.getChild('ParenthesizedExpression')
    const test = wrapped && expressions(wrapped)[0]
    const then = node.lastChild
    if (!test || !then) return
    const inside = then.name === 'Block' ? statements(then) : [then]
    const last = inside.at(-1)
    const leaves = last && exit(last)
    const runs = inside.slice(0, -1).map(action)
    if (!leaves || runs.includes(undefined)) return
    return { test, exit: { ...leaves, text: [...runs.filter(Boolean), leaves.text].join(', then ') } }
  }

  function holds(test: Node) {
    return said(text(test), line(test), strict)
  }

  /** `const name = value`, one at a time. */
  function binding(node: Node) {
    if (node.name !== 'VariableDeclaration') return
    const names = node.getChildren('VariableDefinition')
    const values = expressions(node)
    if (names.length !== 1 || values.length !== 1 || node.getChild('ObjectPattern') || node.getChild('ArrayPattern')) return
    return { name: text(names[0]), value: unwrap(values[0])!, line: line(node) }
  }

  return { text, line, lastLine, short, called, result, exit, action, statements, guard, holds, binding }
}

export type Reader = ReturnType<typeof reader>

/* A lookup, the thing it finds, and a comparison: shown as one connected picture. */

const missing = /^(?:!\s*([\w$.]+(?:->[\w$]+)*)|([\w$.]+(?:->[\w$]+)*)\s*={2,3}\s*(?:undefined|null|nil|NULL|nullptr))$/
const kindCheck = /^typeof\s+([\w$.]+)\s*!={1,2}\s*["'](\w+)["']$/
const noField = /^!\s*\(\s*["']([\w$]+)["']\s+in\s+([\w$]+)\s*\)$/

export const a = (kind: string) => (/^(?!us[aeiu]|uni)[aeiou]/.test(kind) ? 'an ' : 'a ') + kind

function scene(read: Reader, params: Map<string, string>, body: Node, statements: Node[]): Scene | undefined {
  const { text, line } = read
  const last = statements.at(-1)
  const returns = last?.name === 'ReturnStatement'
  const steps = body.name !== 'Block' ? [] : returns ? statements.slice(0, -1) : statements
  const final = body.name !== 'Block' ? body : returns ? expressions(last)[0] ?? null : null
  if (body.name === 'Block' && !last) return
  const at = line(last ?? body)
  let lookup: Scene['lookup']
  const fields: Field[] = []
  const aliases = new Map<string, string>()
  /** Go's second answer from a lookup, which says whether it found anything. */
  let located: string | undefined
  const known = new Map<string, string>()
  const runs: string[] = []
  const guards: Array<{ parts: string[]; test: Node; exit: NonNullable<ReturnType<Reader['exit']>>; line: number }> = []

  for (const step of steps) {
    const found = read.binding(step)
    if (found) {
      const { name, value } = found
      const source = short(text(value), 120)
      known.set(name, source)
      const member = memberOf.exec(source)
      if (!lookup) {
        lookup = looksUp(read, params, name, value, found.line)
        const worked = lookup && step.getChild('FoundDefinition')
        if (worked) located = text(worked)
      }
      else if (member && member[1] === lookup.result) {
        fields.push({ name: member[2], alias: name })
        aliases.set(name, member[2])
      }
      continue
    }
    const leaving = read.guard(step)
    if (!leaving) {
      const run = read.action(step)
      if (run === undefined) return
      if (run) runs.push(run)
      continue
    }
    // Work done before a check would be missing from what that check's exit says.
    if (runs.length) return
    guards.push({ parts: split(text(leaving.test).replace(/\s+/g, ' '), /\|\|/y), test: leaving.test, exit: leaving.exit, line: line(step) })
  }

  const owner = lookup?.result
  const field = (source: string) => {
    if (aliases.has(source)) return aliases.get(source)
    const member = memberOf.exec(source)
    return member && member[1] === owner ? member[2] : undefined
  }
  const note = (name: string) => {
    let item = fields.find(item => item.name === name)
    if (!item) fields.push(item = { name })
    return item
  }

  let compare: Comparison | undefined
  const compared = (node: Node, yes: string, no: string, where: number) => {
    const found = comparison(read, node, known)
    if (!found || compare) return
    for (const side of [found.left, found.right]) {
      const name = field(side)
      if (name) note(name).compared = true
    }
    compare = { ...found, yes, no, line: where }
    return true
  }

  const cases: Case[] = []
  for (const { parts, test, exit, line: where } of guards) {
    const [first] = parts
    if (located && first === '!' + located && parts.length === 1) {
      cases.push({ at: 'lookup', label: 'nothing is found', good: '`' + owner + '` was found', text: exit.text, line: where })
      continue
    }
    const lost = missing.exec(first)
    const kind = kindCheck.exec(first)
    const absent = noField.exec(first)
    const subject = lost?.[1] ?? lost?.[2] ?? kind?.[1]
    // Every part of the condition has to be about the same thing.
    const about = (name: string) => parts.every(part => {
      const found = missing.exec(part)
      return (found?.[1] ?? found?.[2] ?? kindCheck.exec(part)?.[1]) === name
    })
    const text = exit.text
    if (subject && subject === owner && about(subject)) {
      const also = lost && parts.map(part => kindCheck.exec(part)?.[2]).find(Boolean)
      cases.push(lost ? { at: 'lookup', label: 'nothing is found', good: '`' + subject + '` was found' + (also ? ' and is ' + a(also) : ''), text, line: where }
        : { at: 'object', label: '`' + subject + '` is the wrong kind', good: '`' + subject + '` is ' + a(kind![2]), text, line: where, wrong: 'not ' + kind![2] })
    } else if (subject && field(subject) && about(subject)) {
      const name = field(subject)!
      note(name)
      cases.push(lost ? { at: 'object', label: '`' + name + '` is missing', good: '`' + name + '` is there', text, line: where, field: name }
        : { at: 'object', label: '`' + name + '` isn’t ' + a(kind![2]), good: '`' + name + '` is ' + a(kind![2]), text, line: where, field: name, wrong: 'not ' + a(kind![2]) })
    } else if (absent && parts.length === 1 && absent[2] === owner) {
      note(absent[1])
      cases.push({ at: 'object', label: '`' + absent[1] + '` is missing', good: '`' + absent[1] + '` is there', text, line: where, field: absent[1] })
    } else if (parts.length !== 1 || !compared(test, text, '', where)) return
  }

  const ending = [...joined(runs), ...(returns || final ? [read.result(final)] : runs.length ? [] : ['finishes'])].join(', then ')
  // A comparison checked along the way ends here when it doesn't hold.
  if (compare) compare.no = ending
  else if (final && !runs.length) compared(final, 'answers yes', 'answers no', at)
  if (!lookup && !compare) return
  // On its own, a comparison is only worth a line when there's a real amount or moment on it.
  if (!lookup && !compare!.time && !compare!.fixed) return
  if (compare && !lookup && guards.length > 1) return
  if (lookup && !cases.length && !compare) return
  const object = owner ? { name: owner, fields: fields.slice(0, 4), line: cases.find(item => item.at === 'object')?.line ?? lookup!.line } : undefined
  if (fields.length > 4) return
  return { kind: 'scene', lookup, object, compare, cases, end: { text: ending, line: at } }
}

function looksUp(read: Reader, params: Map<string, string>, result: string, value: Node, line: number): Scene['lookup'] {
  const { text } = read
  const literal = (source: string) => /^(["']).{1,24}\1$/.test(source)
  const usable = (source: string) => simplePath.test(source) && source.length < 32 || literal(source)
  const isList = (source: string) => mapped.test(params.get(source) ?? '') ||
    lists.test(source.split(/\.|->/).at(-1)!)
  const found = (list: string, key: string, by?: string) => usable(key) && simplePath.test(list) && list.length < 32
    ? { list, key: literal(key) ? key.slice(1, -1) : key, literal: literal(key), result, by, line } : undefined
  if (value.name === 'MemberExpression' && value.getChild('[')) {
    const [list, key] = expressions(value)
    if (list && key && isList(text(list))) return found(text(list), text(key))
  }
  if (value.name !== 'CallExpression') return
  const callee = value.firstChild && text(value.firstChild)
  const args = value.getChild('ArgList')
  const given = args ? expressions(args).map(text) : []
  if (!callee || !simplePath.test(callee)) return
  const method = /^(.+)(?:\.|->)get$/.exec(callee)
  if (method) return given.length === 1 && isList(method[1]) ? found(method[1], given[0]) : undefined
  // Handing a map and a key to something named like a lookup is a lookup too.
  const named = callee.split(/\.|->|::/).at(-1)!
  // C names these the other way round, as in `cache_get(cache, key)`.
  const reversed = /_(?:get|find|lookup)$/.test(named)
  if (!finds.test(named) && !reversed || given.length !== 2) return
  const list = given.find(item => mapped.test(params.get(item) ?? '') || reversed && lists.test(item))
  const key = given.find(item => item !== list)
  return list && key ? found(list, key, callee) : undefined
}

function comparison(read: Reader, node: Node, known: Map<string, string>): Omit<Comparison, 'yes' | 'no' | 'line'> | undefined {
  const value = unwrap(node)
  if (value?.name !== 'BinaryExpression') return
  const [first, second] = expressions(value)
  const sign = value.getChild('CompareOp')
  const operator = sign && read.text(sign)
  if (!first || !second || !operator || !/^[<>]=?$/.test(operator)) return
  const [left, right] = [read.text(first), read.text(second)]
  const side = /^(?:[\w$]+(?:\??(?:\.|->)[\w$]+){0,2}|Date\.now\(\)|performance\.now\(\)|\d[\d_]*(?:\.\d+)?)$/
  if (!side.test(left) || !side.test(right) || left === right) return
  const number = (source: string) => /^\d/.test(source) ? Number(source.replaceAll('_', ''))
    : /^\d[\d_]*$/.test(known.get(source) ?? '') ? Number(known.get(source)!.replaceAll('_', '')) : undefined
  const [a, b] = [number(left), number(right)]
  if (a !== undefined && b !== undefined) return
  const fixed = a ?? b
  if (fixed !== undefined && fixed > 1e9) return
  const moves = a !== undefined ? 'right' : b !== undefined ? 'left' : /now/i.test(left) ? 'left' : 'right'
  return { left, right, operator, moves, fixed, time: fixed === undefined && [left, right].every(side => time.test(side) && !span.test(side)) }
}

/* Lines that run through each check in turn: the ways a call can go, or the turns of a loop. */

/** The first name a condition is about, such as `user` in `!user.email`. */
function subjectOf(test: string) {
  return /^(?:[!(\s]|typeof\s|not\s|(?:len|count|strlen|isset|empty)\()*([A-Za-z_$][\w$]*)/.exec(test)?.[1]
}

/** A catch for one kind of error only runs for that kind. */
function failure(read: Reader, handler: Node) {
  const kind = handler.getChild('CatchType')
  const name = kind && short(read.text(kind), 40)
  return !name || /^(?:\\?Exception|\\?Throwable|std::exception)$/.test(name) ? 'something goes wrong' : 'it fails with ' + code(name)
}

type Path = { gates: number; rows: Row[]; runs: string[]; at?: number; ended?: { kind: string; text: string; line: number } }

function walk(read: Reader, statements: Node[], path: Path, loop: boolean): boolean {
  for (const [index, node] of statements.entries()) {
    const leaving = read.guard(node)
    if (leaving) {
      if (!loop && (leaving.exit.kind === 'next' || leaving.exit.kind === 'stop')) return false
      const { kind, text } = leaving.exit
      path.rows.push({ stop: path.gates++, ends: kind === 'throw' ? 'failed' : 'left', line: read.line(node), about: subjectOf(read.text(leaving.test)),
        when: read.holds(leaving.test), does: text, halts: loop && kind !== 'next' })
    } else if (node.name === 'TryStatement') {
      const [block] = node.getChildren('Block')
      const handler = node.getChild('CatchClause')
      // Which catch runs depends on the error, and one line can't show that.
      if (node.getChildren('CatchClause').length > 1) return false
      const caught = handler?.getChild('Block')
      if (!block || !caught || !handler || node.getChild('FinallyClause')) return false
      const inside = read.statements(caught)
      const last = inside.at(-1)
      const leaves = last && read.exit(last)
      const runs = (leaves ? inside.slice(0, -1) : inside).map(read.action)
      if (runs.includes(undefined) || !loop && (leaves?.kind === 'next' || leaves?.kind === 'stop')) return false
      const said = [...runs.filter(Boolean), leaves ? leaves.text : loop ? 'moves on to the next one' : 'carries on'].join(', then ')
      // Carrying on only means "the next one" when nothing else follows in this turn.
      if (!leaves && index < statements.length - 1) return false
      const gate = path.gates++
      const before = path.rows.length
      if (!walk(read, read.statements(block), path, loop)) return false
      // An error raised in here lands in this same catch, rather than leaving.
      if (path.ended?.kind === 'throw' || path.rows.slice(before).some(row => row.ends === 'failed')) return false
      path.rows.push({ stop: gate, ends: 'failed', line: read.line(handler), when: failure(read, handler), does: said,
        halts: loop && !!leaves && leaves.kind !== 'next' })
      if (path.ended && index < statements.length - 1) return false
    } else {
      const ended = read.exit(node)
      if (ended) {
        if (index < statements.length - 1 || loop && ended.kind !== 'next') return false
        path.ended = ended
        continue
      }
      if (node.name === 'FunctionDeclaration' || node.name === 'TypeAliasDeclaration' || node.name === 'InterfaceDeclaration') continue
      const runs = read.action(node)
      if (runs === undefined) return false
      if (runs) path.at = path.runs.push(runs) && read.line(node)
    }
    if (path.gates > maxGates) return false
  }
  return true
}

function joined(runs: string[]) {
  const names = [...new Set(runs)]
  return names.length > 3 ? [...names.slice(0, 2), 'does ' + (names.length - 2) + ' more things'] : names
}

export const sentence = (text: string) => text[0].toUpperCase() + text.slice(1) + '.'

function ways(read: Reader, statements: Node[], last: number): Tracks | undefined {
  const path: Path = { gates: 0, rows: [], runs: [] }
  if (!walk(read, statements, path, false) || !path.rows.length) return
  path.rows.sort((a, b) => a.stop - b.stop)
  const does = [...joined(path.runs), path.ended?.text ?? 'finishes'].join(', then ')
  return { kind: 'tracks', gates: path.gates, rows: [...path.rows, { stop: path.gates, ends: path.ended?.kind === 'throw' ? 'failed' : 'through', does, line: path.ended?.line ?? last }] }
}

function turns(read: Reader, statements: Node[]): Tracks | undefined {
  const loops = statements.filter(node => node.name === 'ForStatement')
  const [loop] = loops
  if (loops.length !== 1) return
  const index = statements.indexOf(loop)
  // Anything beside the loop has to be plain, or the picture would hide a choice.
  if (statements.some((node, at) => node !== loop && read.action(node) === undefined &&
    !(at === statements.length - 1 && read.exit(node)))) return
  const spec = loop.getChild('ForOfSpec')
  const body = loop.getChild('Block')
  if (!spec || !body) return
  const list = expressions(spec).at(-1)
  const name = spec.getChild('VariableDefinition')
  if (!list) return
  const path: Path = { gates: 0, rows: [], runs: [] }
  if (!walk(read, read.statements(body), path, true)) return
  const item = name ? read.text(name) : 'item'
  const from = short(read.text(list), 40)

  let into: string | undefined
  const added = path.runs.map(run => /^(?:runs `([\w$.>-]+?)(?:\.|->)(?:push|add|append|set|push_back|emplace_back|put)`|adds to `([\w$.>-]+)`)$/.exec(run)?.slice(1).find(Boolean)).filter(Boolean)
  if (new Set(added).size === 1) into = added[0]
  const others = joined(path.runs.filter(run => !into || !run.startsWith('runs `' + into + '.') && !run.startsWith('runs `' + into + '->') && run !== 'adds to ' + code(into)))
  const done = [...others, ...(into ? ['adds to ' + code(into)] : []), ...(path.ended && !others.length && !into ? [path.ended.text] : [])].join(', then ')
  const through: Row = { stop: path.gates, ends: 'through', does: done || 'carries on to the next one', line: path.at ?? read.line(body) }
  const stops = path.rows.filter(row => !row.halts).sort((a, b) => a.stop - b.stop)
  const halts = path.rows.filter(row => row.halts).sort((a, b) => a.stop - b.stop)
  // A turn that ends the loop comes last, because nothing comes after it.
  if (halts.length > 1) return
  const rows = [through, ...stops, ...halts]
  const last = statements.at(-1)!
  const leaves = index < statements.length - 1 ? read.exit(last) : undefined
  const around = (nodes: Node[]) => joined(nodes.map(node => read.exit(node) ? null : read.action(node)).filter(run => !!run) as string[])
  const after = [...around(statements.slice(index + 1)), ...(leaves ? [leaves.text] : [])].join(', then ')
  return { kind: 'tracks', gates: path.gates, rows, end: after ? { text: after, line: leaves?.line ?? read.line(last) } : undefined,
    loop: { item, named: !!name, before: around(statements.slice(0, index)).join(', then ') || undefined, list: simplePath.test(from) ? from : undefined, into, line: read.line(loop) } }
}

/** Single choices Glimpse already understands in every language it reads. */
function known(block: BlockContext, python: boolean): Tracks | undefined {
  const flow = block.branchFlow
  if (!flow || flow.guards.length > maxGates) return
  const { form, subject, guards, fallback } = flow
  const leads = ({ kind, label }: typeof fallback) => {
    const value = short(label.replace(/^(?:return|throw|raise)\b\s*/, '').replace(/;$/, ''))
    const message = /\(\s*("|')((?:(?!\1)[^\\\n])+)\1\s*\)$/.exec(value)?.[2]
    return kind === 'throw' ? 'stops with an error' + (message ? ': “' + message + '”' : value ? ': ' + code(value) : '') : 'answers ' + answer(value)
  }
  const cases = form === 'switch' || form === 'match' || form === 'pythonMatch'
  const rows = guards.map(({ condition: when, line, exit }, stop): Row => {
    const test = when.replace(/^(?:else\s+)?(?:if|elif)\s*/, '').replace(/:$/, '').replace(/^\(([^()]*(?:\([^()]*\)[^()]*)*)\)$/, '$1').trim()
    const words = form === 'jsonParse' ? code(short(test)) + ' works'
      : cases && subject ? code(subject) + ' matches ' + code(short(test))
        : said(test, line, block.signature.includes('fn ') && !python)
    return { stop, about: subject && /^[\w$]+$/.test(subject) ? subject : subjectOf(test), ends: exit.kind === 'throw' ? 'failed' : 'left', line, when: words, does: leads(exit) }
  })
  return { kind: 'tracks', gates: guards.length, rows: [...rows, { stop: guards.length, ends: fallback.kind === 'throw' ? 'failed' : 'through',
    line: fallback.line, does: leads(fallback) }] }
}

/* Each thing in the picture gets one color, and keeps it in the sentence and the code. */

function things(picture: Scene | Tracks) {
  const names: string[] = []
  const add = (name?: string) => { if (name && /^[\w$]+$/.test(name) && !/^\d/.test(name) && !names.includes(name)) names.push(name) }
  if (picture.kind === 'scene') {
    const { lookup, object, compare } = picture
    if (lookup && !lookup.literal) add(lookup.key)
    add(lookup?.result)
    for (const field of object?.fields ?? []) if (field.compared) add(field.alias)
    if (compare) for (const side of [compare.left, compare.right]) add(side)
  } else {
    if (picture.loop?.named) add(picture.loop.item)
    add(picture.loop?.into)
    for (const row of picture.rows) if (row.about !== 'this' && row.about !== 'self' && row.about !== '$this') add(row.about)
  }
  return Object.fromEntries(names.slice(0, 5).map((name, index) => [name, index + 1 as Tone]))
}

function marked(fn: Node, tones: Record<string, Tone>, text: (node: Node) => string) {
  const marks: Mark[] = []
  const visit = (node: Node) => {
    if (node.name === 'VariableName' || node.name === 'VariableDefinition') {
      const name = text(node)
      if (Object.hasOwn(tones, name)) marks.push({ from: node.from, to: node.to, tone: tones[name] })
    }
    for (let child = node.firstChild; child; child = child.nextSibling) visit(child)
  }
  visit(fn)
  return marks
}

/** Finds names by spelling in languages parsed elsewhere, passing over text and comments. */
function spelled(source: string, path: string, block: BlockContext, tones: Record<string, Tone>) {
  const marks: Mark[] = []
  if (!Object.keys(tones).length) return marks
  const text = source.replace(/\r\n?/g, '\n')
  const rows = text.split('\n')
  const start = rows.slice(0, block.line - 1).reduce((sum, row) => sum + row.length + 1, 0)
  const skipped = /\.pyi?$/i.test(path) ? /"""[^]*?"""|'''[^]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#.*/
    : /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\\n])'|\/\/.*|\/\*[^]*?\*\//
  const pattern = new RegExp(skipped.source + '|(?<![\\w.])(?:' + Object.keys(tones).map(name => name.replaceAll('$', '\\$')).join('|') + ')(?!\\w)', 'g')
  for (const { 0: name, index } of rows.slice(block.line - 1, block.endLine).join('\n').matchAll(pattern)) {
    if (Object.hasOwn(tones, name)) marks.push({ from: start + index, to: start + index + name.length, tone: tones[name] })
  }
  return marks
}

function parameterTypes(fn: Node, text: (node: Node) => string) {
  const types = new Map<string, string>()
  let name = ''
  for (let node = fn.getChild('ParamList')?.firstChild; node; node = node.nextSibling) {
    if (node.name === 'VariableDefinition') types.set(name = text(node), '')
    else if (node.name === 'TypeAnnotation' && name) types.set(name, text(node).replace(/^:\s*/, ''))
    else if (node.name === ',') name = ''
  }
  return types
}

export type Choice = { from: number; to: number; when: string; otherwise?: number }

/** Every `if` that doesn't simply leave, so a list of steps can say when its steps really run. */
export function choicesIn(source: string, path: string, block: BlockContext | null): Choice[] {
  // Translated languages write their conditions into the steps themselves.
  if (translationOf(block)) return []
  const parsed = block && parseModule(source, path)
  if (!parsed || block.line > parsed.doc.lines) return []
  const found = enclosing(parsed.tree, parsed.doc, parsed.doc.line(block.line).from)
  if (!found?.name || parsed.doc.sliceString(found.name.from, found.nameEnd ?? found.name.to) !== block.name) return []
  const read = reader(parsed.source)
  const choices: Choice[] = []
  const line = (at: number) => parsed.doc.lineAt(at).number
  const visit = (node: Node) => {
    if (node !== found.fn && /^(?:Function|ArrowFunction|Method|Class)/.test(node.name)) return
    if (node.name === 'IfStatement' && !read.guard(node)) {
      const wrapped = node.getChild('ParenthesizedExpression')
      const test = wrapped && expressions(wrapped)[0]
      const other = node.getChild('else')
      if (test) choices.push({ from: line(node.from), to: line(other ? Math.max(other.from - 1, node.from) : node.to), when: read.holds(test), otherwise: other ? line(other.from) : undefined })
    }
    for (let child = node.firstChild; child; child = child.nextSibling) visit(child)
  }
  visit(found.body)
  return choices
}

export function pictureFor(source: string, path: string, block: BlockContext | null): Picture | undefined {
  if (!block) return
  const fallback = () => {
    const flow = known(block, /\.pyi?$/i.test(path))
    if (!flow) return
    const tones = things(flow)
    return { ...flow, tones, marks: spelled(source, path, block, tones) }
  }
  const other = translationOf(block)
  if (other) {
    const read = reader(other.source, other.strict)
    const picture = drawn(read, other.types, other.body, other.body, block)
    // The body doesn't reach the names in the first line, so they're added here.
    const first = other.names.filter(name => picture && Object.hasOwn(picture.tones, read.text(name as Node)))
      .map(({ from, to }): Mark => ({ from, to, tone: picture!.tones[read.text({ from, to } as Node)] }))
    return picture && { ...picture, marks: [...first, ...picture.marks] }
  }
  const parsed = parseModule(source, path)
  if (!parsed || block.line > parsed.doc.lines) return fallback()
  const { doc, tree } = parsed
  const start = doc.line(block.line)
  let found = enclosing(tree, doc, start.from)
  if (found && found.name && doc.sliceString(found.name.from, found.nameEnd ?? found.name.to) !== block.name) found = null
  if (!found) return fallback()
  const { fn, body } = found
  const read = reader(parsed.source)
  return drawn(read, parameterTypes(fn, read.text), fn, body, block)
}

function drawn(read: Reader, params: Map<string, string>, fn: Node, body: Node, block: BlockContext): Picture | undefined {
  const statements = body.name === 'Block' ? read.statements(body) : []
  const picture = scene(read, params, body, statements) ?? turns(read, statements) ??
    ways(read, statements, block.endLine) ?? known(block, false)
  if (!picture) return
  const tones = things(picture)
  return { ...picture, tones, marks: marked(fn, tones, read.text) }
}

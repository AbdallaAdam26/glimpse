import type { BlockContext } from '../editor/blockContext'
import type { BranchFlow } from '../editor/branchFlow'
import type { OutlineItem } from '../editor/outline'
import { jsExceptionSteps } from '../editor/jsExceptionSteps'
import { pythonExceptionSteps } from '../editor/pythonExceptionSteps'
import { rustActions } from '../editor/rustActions'
import { rustWalkthrough } from '../editor/rustWalkthrough'
import { walkthroughDefaults } from '../editor/walkthroughDefaults'
import { walkthroughLoops } from '../editor/walkthroughLoops'
import { translationOf } from '../editor/translatedContext'
import type { Choice } from './picture'
import { answer, assertion, code, condition } from './plain'
import { writtenSteps } from './steps'
import type { Subject } from './subject'

export type StepKind = 'do' | 'wait' | 'check' | 'repeat' | 'handle' | 'end' | 'part'
/** One stop on the map: a short label for the picture and a sentence to read beside it. */
export type Step = {
  kind: StepKind
  label: string
  text: string
  from: number
  to: number
  /** Where a check leads when it holds. */
  exit?: string | null
  /** The precise version, for readers who want it. */
  detail?: string | null
}
export type Explanation = { summary: string; steps: Step[] }

type Fact = BlockContext['facts'][number]

export function list(items: string[]) {
  if (items.length < 2) return items[0] ?? ''
  return items.slice(0, -1).join(', ') + ' and ' + items.at(-1)
}

export function count(amount: number, one: string, many = one + 's') {
  return amount + ' ' + (amount === 1 ? one : many)
}

function unique<T>(items: T[]) {
  return [...new Set(items)]
}

/** Parameter names from a signature in any of the parsed languages. */
export function parameters(signature: string) {
  const open = signature.indexOf('(')
  if (open < 0) return []
  const parts: string[] = []
  let depth = 0
  let part = ''
  let quote = ''
  for (let index = open + 1; index < signature.length; index++) {
    const char = signature[index]
    if (quote) {
      if (char === '\\') index++
      else if (char === quote) quote = ''
      continue
    }
    if (char === '"' || char === '`' || char === "'" && signature.indexOf("'", index + 1) > 0) {
      quote = char
      continue
    }
    if (char === ')' && depth === 0) break
    if ('([{<'.includes(char)) depth++
    else if (')]}'.includes(char) || char === '>' && signature[index - 1] !== '=' && signature[index - 1] !== '-') depth--
    if (char === ',' && depth === 0) {
      parts.push(part)
      part = ''
    } else part += char
  }
  parts.push(part)
  return parts
    .map(value => value.trim().replace(/^(?:(?:mut|public|private|protected|readonly)\s+)+/, '').replace(/^(?:\.\.\.|\*{1,2}|&(?:mut\s+)?)/, ''))
    .map(value => /^[\w$]+/.exec(value)?.[0] ?? '')
    .filter(name => name && name !== 'self' && name !== 'this')
}

function firstSentence(text: string) {
  const line = text.replace(/^\s*@\w+.*$/gm, '').trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' ')
  const end = /[.!?](?=\s|$)/.exec(line)
  const sentence = end ? line.slice(0, end.index + 1) : line
  return sentence.length > 280 ? sentence.slice(0, 279).trimEnd() + '…' : sentence
}

function calls(facts: Fact[]) {
  return unique(facts.filter(fact => fact.kind === 'call').map(fact => fact.label)).filter(name => /^(?:[\w$.:!#]|->)+$/.test(name))
}

function named(block: BlockContext) {
  return [...translationOf(block)?.params.keys() ?? parameters(block.signature)]
}

function shape(block: BlockContext) {
  const names = named(block)
  const used = unique([...calls(block.facts).filter(name => !wraps.test(name)),
    ...rustActions(block).actions.flatMap(action => action.kind === 'call' ? action.callee : [])]).slice(0, 3)
  const takes = names.length ? 'Takes ' + list(names.slice(0, 4).map(code)) : ''
  const sentences = [used.length ? (takes ? takes + ' and uses ' : 'Uses ') + list(used.map(code)) + '.' : takes ? takes + '.' : 'Needs nothing to start.']
  const waits = block.facts.filter(fact => fact.kind === 'await').length
  const throws = block.facts.some(fact => fact.kind === 'throw')
  if (waits) sentences.push('It waits ' + (waits === 1 ? 'once' : waits === 2 ? 'twice' : waits + ' times') + ' for something to finish.')
  if (throws) sentences.push('It can stop with an error.')
  return sentences.join(' ')
}

// Rust wraps plain results in these, which says nothing about what the code does.
const wraps = /^(?:Ok|Err|Some|None)$/

/** Test names are usually sentences already. */
function testSummary(block: BlockContext, path: string) {
  const { test, actions } = rustActions(block)
  if (!test && !(/\.pyi?$/i.test(path) && /^test_\w/.test(block.name))) return
  const name = block.name.replace(/^test_/, '').replaceAll('_', ' ').trim()
  const checks = actions.filter(action => action.kind === 'assert').length
  return 'A test: ' + name + '.' + (checks ? ' It makes ' + count(checks, 'check') + '.' : '')
}

/** Rust statements that single facts leave out: method calls, assertions and the final value. */
function rustSteps(block: BlockContext) {
  return rustActions(block).actions.map((action): Found => {
    const from = action.line
    if (action.kind === 'assert') return { from, kind: 'check', label: 'Expect', text: 'Expects that ' + assertion(action.macro, action.source) + '.' }
    if (action.kind === 'call') {
      return action.into ? { from, kind: 'do', label: 'Set', text: 'Sets ' + code(action.into) + ' from ' + code(action.callee) + '.' }
        : { from, kind: 'do', label: 'Run', text: 'Runs ' + code(action.callee) + '.' }
    }
    const wrapped = /^(Ok|Some|Err)\((.*)\)$/.exec(action.source)
    if (wrapped?.[1] === 'Err') return { from, kind: 'end', label: 'Error', text: 'Stops with an error: ' + code(wrapped[2]) + '.' }
    if (wrapped?.[2] === '()') return { from, kind: 'end', label: 'Done', text: 'Finishes successfully.' }
    return { from, kind: 'end', label: 'Answer', text: 'Answers ' + answer(wrapped?.[2] ?? action.source) + '.' }
  })
}

const words = new Set('await else elif false for from instanceof not none null return self string number object this throw true typeof undefined'.split(' '))

function mentioned(facts: Fact[]) {
  return facts.filter(fact => fact.kind === 'guard' || fact.kind === 'return')
    .flatMap(fact => fact.label.match(/[A-Za-z_$][\w$]*/g) ?? []).filter(name => !words.has(name.toLowerCase()))
}

/** Mark the names the block really uses, so they read as code inside a sentence. */
function marked(text: string, block: BlockContext) {
  if (text.includes('`')) return text
  const names = unique([block.name, ...named(block), ...calls(block.facts), ...mentioned(block.facts)])
    .filter(name => name.length > 2 && /^[\w$.]+$/.test(name))
    .sort((a, b) => b.length - a.length)
  if (!names.length) return text
  const pattern = names.map(name => name.replace(/[$.]/g, '\\$&')).join('|')
  return text.replace(new RegExp('(?<![\\w$.])(?:' + pattern + ')(?![\\w$])', 'g'), code)
}

/** What sits between the first bracket after the keyword and the one that closes it. */
function bracketed(row: string) {
  const open = row.indexOf('(')
  let depth = 0
  for (let index = open; open >= 0 && index < row.length; index++) {
    if (row[index] === '(') depth++
    else if (row[index] === ')' && --depth === 0) return row.slice(open + 1, index)
  }
}

function loopText(row: string) {
  const [, keyword, rest] = /\b(for(?:\s+await)?|while)\b(.*)/.exec(row) ?? []
  if (!keyword) return 'Repeats the steps inside.'
  const header = /^\s*\(/.test(rest) && bracketed(rest)
  if (keyword === 'while') {
    const condition = header || /^\s+(.+?)\s*[:{]/.exec(rest)?.[1]
    return condition ? 'Repeats while ' + code(condition) + '.' : 'Repeats the steps inside.'
  }
  const each = header ? /^(?:const|let|var)\s+(.+?)\s+of\s+(.+)$/.exec(header) : /^\s+(.+?)\s+in\s+(.+?)\s*[:{]/.exec(rest)
  return each ? 'Goes through ' + code(each[2]) + ', one ' + code(each[1]) + ' at a time.' : 'Repeats the steps inside.'
}

function clause(description: string): Pick<Step, 'kind' | 'label' | 'text'> {
  if (description.startsWith('Try block')) {
    return { kind: 'handle', label: 'Try', text: description.endsWith('finally clause')
      ? 'Tries this, then always cleans up.' : 'Tries this, and is ready for it to fail.' }
  }
  if (description === 'Finally clause') return { kind: 'handle', label: 'Clean up', text: 'Cleans up, whether or not it worked.' }
  const error = / for (.+)$/.exec(description)
  return { kind: 'handle', label: 'If it fails', text: error ? 'If it fails with ' + code(error[1]) + ', continues here.' : 'If it fails, continues here.' }
}

type Found = Omit<Step, 'to'> & { at?: number }

/** Loops, error handling and fallbacks: the turns in the road that calls and returns don't show. */
function turns({ code: source, from: first }: Subject, block: BlockContext) {
  const rows = source.split('\n')
  const found: Found[] = []
  const rust = rustWalkthrough(block)
  for (const { from, line } of [...walkthroughLoops(block), ...rust.filter(step => /^(?:for|while|loop)$/.test(step.label))]) {
    found.push({ at: from, from: line, kind: 'repeat', label: 'Repeat', text: loopText(rows[line - first] ?? '') })
  }
  for (const { from, line, description } of [...jsExceptionSteps(block) ?? [], ...pythonExceptionSteps(block) ?? []]) {
    found.push({ at: from, from: line, ...clause(description) })
  }
  found.sort((a, b) => a.at! - b.at!)
  const after: Found[] = rust.filter(step => step.label === '?')
    .map(({ line }) => ({ from: line, kind: 'do', label: 'Run', text: 'Stops early if this fails.' }))
  for (const { line, label } of walkthroughDefaults(block)) {
    after.push({ from: line, kind: 'do', label: 'Set', text: 'Uses a fallback if the value is ' + (label === '??' ? 'missing.' : 'empty or missing.') })
  }
  return { before: found, after }
}

function bare(label: string) {
  return label.replace(/^(?:return|throw|raise)\b\s*/, '').replace(/;$/, '').trim()
}

function leads(kind: string, label: string) {
  const value = bare(label)
  if (kind !== 'throw') return 'stops and answers ' + answer(value) + '.'
  return 'stops with an error' + (value ? ': ' + code(value) : '') + '.'
}

function check(raw: string, strict: boolean) {
  const text = raw.replace(/^(?:else\s+)?(?:if|elif|while)\s*/, '').replace(/:$/, '').replace(/^\(([^()]*(?:\([^()]*\)[^()]*)*)\)$/, '$1').trim()
  const said = condition(text, strict)
  return said ? 'Checks whether ' + said + '.' : 'Checks ' + code(text) + '.'
}

function factSteps(facts: Fact[], strict: boolean) {
  const steps: Found[] = []
  const ordered = [...facts].sort((a, b) => a.line - b.line)
  for (const { kind, label, line } of ordered) {
    const on = (...wanted: Fact['kind'][]) => ordered.find(other => other.line === line && wanted.includes(other.kind))
    if (kind === 'guard') {
      const exit = on('return', 'throw')
      steps.push({ from: line, kind: 'check', label: 'Check', text: check(label, strict), exit: exit && 'If so, ' + leads(exit.kind, exit.label) })
    } else if (kind === 'await') {
      steps.push({ from: line, kind: 'wait', label: 'Wait', text: 'Waits for ' + code(label.replace(/^await\s+/, '').replace(/\.await$/, '')) + ' to finish.' })
    } else if (on('guard')) continue
    else if (kind === 'return') steps.push({ from: line, kind: 'end', label: 'Answer', text: 'Answers ' + answer(bare(label)) + '.' })
    else if (kind === 'throw') {
      steps.push({ from: line, kind: 'end', label: 'Error', text: 'Stops with an error' + (bare(label) ? ': ' + code(bare(label)) : '') + '.' })
    } else if (kind === 'call' && !(strict && wraps.test(label)) && !on('await', 'return', 'throw')) {
      steps.push({ from: line, kind: 'do', label: 'Run', text: 'Runs ' + code(label) + '.' })
    }
  }
  return steps
}

/** Choices written as one expression or a list of cases, which single facts can't describe. */
function choices(flow: BranchFlow | undefined): Found[] {
  if (!flow?.form) return []
  const { subject, form, guards, fallback } = flow
  const cases = form === 'switch' || form === 'match' || form === 'pythonMatch'
  const rows = guards.map(({ condition: when, line, exit }): Found => ({
    from: line, kind: 'check', label: cases ? 'Case' : 'Check',
    text: form === 'jsonParse' ? 'Checks whether ' + code(when) + ' works.'
      : cases && subject ? 'Checks whether ' + code(subject) + ' matches ' + code(when) + '.' : check(when, false),
    exit: 'If so, ' + leads(exit.kind, exit.label),
  }))
  return [...rows, { from: fallback.line, kind: 'end', label: 'Otherwise',
    text: 'In every other case, ' + leads(fallback.kind, fallback.label) }]
}

/** One stop per line, so the map keeps the same order as the code beside it. */
function blockSteps(subject: Subject, block: BlockContext, strict: boolean): Step[] {
  const inside = ({ from }: { from: number }) => from >= subject.from && from <= subject.to
  const other = translationOf(block)
  if (other) return writtenSteps(other).filter(inside).map(step => ({ ...step, to: step.from })).sort((a, b) => a.from - b.from)
  const picked = choices(block.branchFlow).filter(inside)
  const taken = new Set(block.branchFlow?.form
    ? [...block.branchFlow.guards.flatMap(guard => [guard.line, guard.exit.line]), block.branchFlow.fallback.line] : [])
  const { before, after } = turns(subject, block)
  const steps: Step[] = []
  const spans = rustActions(block).actions.filter(action => action.kind === 'call')
  for (const { at, ...found } of [...before, ...rustSteps(block), ...factSteps(block.facts, strict), ...after]) {
    if (!inside(found) || taken.has(found.from)) continue
    // A call written over several lines is still one step.
    const start = found.text.startsWith('Stops early') ? spans.find(({ line, endLine }) => line <= found.from && found.from <= endLine)?.line : undefined
    const same = steps.find(step => step.from === (start ?? found.from))
    if (!same) steps.push({ ...found, to: found.from })
    else if (!same.text.includes(found.text) && !(found.label === 'Run' && same.text.includes(found.text.slice(6, -2) + '('))) {
      same.text += ' ' + found.text
      same.exit ??= found.exit
    }
  }
  return [...steps, ...picked.map(step => ({ ...step, to: step.from }))].sort((a, b) => a.from - b.from)
}

const limit = 14
const brief = 6

/** Says when a step only happens sometimes. */
export function withChoices(steps: Step[], choices: Choice[], { from, to }: { from: number; to: number }): Step[] {
  const rest = [...steps]
  const added: Step[] = []
  for (const choice of choices) {
    if (choice.from < from || choice.from > to) continue
    const index = rest.findIndex(step => step.from === choice.from)
    const same = rest[index]
    if (same?.kind === 'check') continue
    if (same && choice.to === choice.from) {
      rest[index] = { ...same, text: 'Only if ' + choice.when + ': ' + same.text[0].toLowerCase() + same.text.slice(1) }
      continue
    }
    const first = choice.from + 1
    const last = Math.max(first, choice.to - 1)
    added.push({ kind: 'check', label: 'Check', text: 'Checks whether ' + choice.when + '.', from: choice.from, to: choice.from,
      exit: 'Only then does ' + (choice.to === choice.from ? 'the rest of this line' : 'the code on ' + (first === last ? 'line ' + first : 'lines ' + first + '–' + last)) +
        ' run.' + (choice.otherwise ? ' If not, it goes to line ' + choice.otherwise + '.' : '') })
  }
  return [...rest.filter(step => !added.some(other => other.from === step.from)), ...added].sort((a, b) => a.from - b.from)
}

/** The short version keeps the turns and results, and drops plain calls first. */
export function shorten(steps: Step[]) {
  if (steps.length <= brief) return steps
  const turning = steps.filter(step => step.kind !== 'do')
  return (turning.length ? turning : steps).slice(0, brief)
}

export function explainLocally(subject: Subject, items: OutlineItem[], path = ''): Explanation {
  const strict = path.endsWith('.rs')
  const { block, kind, from, to } = subject
  if (kind === 'block' && block) {
    const note = block.documentation && firstSentence(block.documentation)
    const plain = !/^(?:Calls |Uses \? )/.test(block.summary?.text ?? '') || !strict
    const summary = note || testSummary(block, path) || (block.summary && plain ? marked(block.summary.text, block) : shape(block))
    return { summary, steps: blockSteps(subject, block, strict).slice(0, limit) }
  }
  if (kind === 'lines') {
    const steps = block ? blockSteps(subject, block, strict).slice(0, limit) : []
    const inside = items.filter(item => item.line >= from && item.endLine <= to)
    const summary = block ? 'Part of ' + code(block.name) + '.'
      : inside.length ? 'Defines ' + list(inside.slice(0, 5).map(item => code(item.name))) + '.' : ''
    return { summary, steps }
  }
  const top = items.filter((item, index) => !items.slice(0, index).some(other => other.endLine >= item.endLine))
  return { summary: top.length ? 'This file defines ' + tally(top) + '.' : '', steps: parts(items) }
}

function tally(items: OutlineItem[]) {
  const kinds = new Map<string, number>()
  for (const item of items) kinds.set(item.kind, (kinds.get(item.kind) ?? 0) + 1)
  return list([...kinds].map(([kind, amount]) => count(amount, kind, kind.endsWith('s') ? kind + 'es' : kind + 's')))
}

function parts(items: OutlineItem[]): Step[] {
  return items.slice(0, 60).map(({ name, kind, line, endLine }) => ({
    kind: 'part', label: kind, text: name, from: line, to: endLine,
  }))
}

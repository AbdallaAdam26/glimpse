import type { Shape } from '../editor/shape'
import { builtIn } from '../editor/translate'
import type { Translation } from '../editor/translatedContext'
import { list, type Step } from './local'
import { reader, sentence, type Reader } from './picture'
import { code } from './plain'

/** Writes a function's steps straight from its statements, in order, with what each one depends on. */
type Found = Omit<Step, 'to'>

const simple = /^[$\w]+$/

function spoken(text: string) {
  return text.replace(/(^|then )answers /g, '$1stops and answers ')
}

function reach(first: number, last: number) {
  return first === last ? 'line ' + first : 'lines ' + first + '–' + last
}

export function writtenSteps({ source, body, strict, language }: Translation): Found[] {
  const read = reader(source, strict)
  const steps: Found[] = []
  const add = (node: Shape, kind: Step['kind'], label: string, text: string, exit?: string) => {
    const from = read.line(node)
    const same = steps.find(step => step.from === from)
    if (!same) steps.push({ from, kind, label, text, exit })
    else if (!same.text.includes(text)) {
      // Each check on a shared line keeps its own ending beside it.
      if (same.exit) same.text += ' ' + same.exit
      same.text += ' ' + text
      same.exit = exit
    }
  }
  const called = (node: Shape) => {
    const name = read.called(node)
    return name && !builtIn.test(name) ? name : undefined
  }
  const brief = (node: Shape) => {
    const line = read.text(node).replace(/\s+/g, ' ').replace(/;$/, '').trim()
    return code(line.length > 60 ? line.slice(0, 59).trimEnd() + '…' : line)
  }
  const inside = (node: Shape, name = 'Block') => read.statements(node.getChild(name) ?? node)
  const span = (node: Shape) => {
    const nodes = read.statements(node)
    return nodes.length ? reach(read.line(nodes[0]), read.lastLine(nodes.at(-1)!)) : undefined
  }

  /** What happens in code that shares its line with the check before it, which has no line to point to. */
  const beside = (header: Shape, nodes: Shape[]) => {
    const line = read.line(header)
    if (!nodes.length || nodes.some(node => read.lastLine(node) !== line)) return
    const does = nodes.filter(node => node.name !== 'SwitchBreak').map(node => read.exit(node)?.text ?? read.action(node))
    return 'If so, ' + (does.includes(undefined) ? 'the code beside it runs' : spoken(does.filter(Boolean).join(', then ') || 'carries on')) + '.'
  }

  function choice(node: Shape) {
    const test = node.getChild('ParenthesizedExpression')?.getChild('Expression')
    const [then, other] = [node.getChild('Block'), node.getChild('else')]
    const when = test ? read.holds(test) : ''
    // A check too tangled for words is shown as it's written.
    const asks = test && !when.startsWith('the check on') ? 'Checks whether ' + when + '.' : 'Checks ' + brief(test ?? node) + '.'
    const leaving = read.guard(node)
    if (leaving) return add(node, 'check', 'Check', asks, 'If so, ' + spoken(leaving.exit.text) + '.')
    const nodes = then ? read.statements(then) : []
    const next = other?.nextSibling
    const [only] = nodes
    const jump = nodes.length === 1 && only.name === 'GotoStatement' ? 'jumps to ' + code(read.text(only.firstChild!))
      : nodes.length === 1 && only.name === 'SwitchBreak' ? 'leaves this case' : undefined
    const does = nodes.length === 1 ? jump ?? read.action(only) : undefined
    if (does && !other) return add(node, 'check', 'Check', asks, 'If so, it ' + does + '.')
    const short = next ? undefined : beside(node, nodes)
    if (short) return add(node, 'check', 'Check', asks, short)
    const lines = then && span(then)
    const otherwise = next ? ' If not, it goes to line ' + read.line(next) + '.' : ''
    add(node, 'check', 'Check', asks, lines ? 'Only then does the code on ' + lines + ' run.' + otherwise : otherwise.trim() || undefined)
    walk(nodes)
    if (next) walk(next.name === 'IfStatement' ? [next] : read.statements(next))
  }

  function cases(node: Shape) {
    const subject = node.getChild('ParenthesizedExpression')?.getChild('Expression')
    let waiting: string[] = []
    let open = false
    for (const item of node.getChildren('SwitchCase')) {
      const tests = item.getChildren('Expression')
      const nodes = inside(item)
      const choosing = node.name === 'SelectStatement'
      waiting.push(...tests.map(test => choosing ? brief(test) + ' is ready first' : node.name === 'TypeSwitchStatement' ? 'it is a ' + brief(test)
        : subject ? code(read.short(read.text(subject), 40)) + ' is ' + brief(test) : read.holds(test)))
      if (!tests.length) waiting.push(choosing ? 'nothing is ready yet' : 'none of the other cases fit')
      if (!nodes.length) continue
      const last = nodes.at(-1)!
      const when = waiting.length > 3 ? 'it’s one of the ' + waiting.length + ' cases listed here' : waiting.join(', or ')
      add(item, 'check', 'Case', 'Checks whether ' + when + (open ? ', or the case above runs on into this one' : '') + '.',
        beside(item, nodes) ?? 'Only then does the code on ' + reach(read.line(nodes[0]), read.lastLine(last)) + ' run.')
      open = last.name === 'FallthroughStatement' || language !== 'go' && last.name !== 'SwitchBreak' && !read.exit(last) && last.name !== 'GotoStatement'
      waiting = []
      if (!beside(item, nodes)) walk(nodes.filter(child => child.name !== 'SwitchBreak' && child.name !== 'FallthroughStatement'))
    }
  }
  function walk(nodes: Shape[]) {
    for (const node of nodes) {
      const ended = read.exit(node)
      if (ended) {
        add(node, 'end', ended.kind === 'throw' ? 'Error' : ended.kind === 'return' ? 'Answer' : 'Next', sentence(ended.text))
        continue
      }
      switch (node.name) {
        case 'IfStatement':
          choice(node)
          continue
        case 'ForStatement':
        case 'WhileStatement':
        case 'DoStatement': {
          const spec = node.getChild('ForOfSpec')
          const over = spec?.getChildren('Expression').at(-1)
          const item = spec?.getChild('VariableDefinition')
          const test = node.getChild('ParenthesizedExpression')?.getChild('Expression')
          const text = over ? 'Goes through ' + brief(over) + ', one ' + (item ? code(read.text(item)) : 'item') + ' at a time.'
            : node.name === 'DoStatement' ? 'Runs the steps inside once' + (test ? ', then repeats while ' + brief(test) : '') + '.'
              : test ? 'Repeats while ' + brief(test) + '.' : 'Repeats until something inside stops it.'
          add(node, 'repeat', 'Repeat', text)
          walk(inside(node))
          continue
        }
        case 'TryStatement':
        case 'TryWithResourcesStatement': {
          const caught = node.getChildren('CatchClause')
          const last = node.getChild('FinallyClause')
          add(node, 'handle', 'Try', (node.name === 'TryStatement' ? 'Tries this' : 'Opens something, tries this and closes it again') +
            (caught.length ? ', and is ready for it to fail.' : last ? ', then always cleans up.' : '.'))
          walk(inside(node))
          for (const item of caught) {
            const kind = item.getChild('CatchType')
            add(item, 'handle', 'If it fails', kind ? 'If it fails with ' + brief(kind) + ', continues here.' : 'If it fails, continues here.')
            walk(inside(item))
          }
          if (last) {
            add(last, 'handle', 'Clean up', 'Cleans up, whether or not it worked.')
            walk(inside(last))
          }
          continue
        }
        case 'SynchronizedStatement':
          add(node, 'wait', 'Wait', 'Waits until nothing else is using this part.')
          walk(inside(node))
          continue
        case 'SwitchStatement':
        case 'TypeSwitchStatement':
        case 'SelectStatement':
          cases(node)
          continue
        case 'VariableDeclaration': {
          const given = node.getChildren('Expression')
          const names = node.getChildren('VariableDefinition')
          const callee = given.length === 1 && given[0].name === 'CallExpression' ? called(given[0]) : undefined
          if (node.getChild('FoundDefinition')) add(node, 'do', 'Find', 'Looks up ' + brief(given[0]) + '.')
          else if (!callee && given.length === 1 && names.length > 1) add(node, 'do', 'Set', 'Sets ' + names.map(name => code(read.text(name))).join(' and ') + ' from ' + brief(given[0]) + '.')
          if (callee) add(node, 'do', names.length ? 'Set' : 'Run', names.length ? 'Sets ' + names.map(name => code(read.text(name))).join(' and ') + ' from ' + code(callee) + '.' : 'Runs ' + code(callee) + '.')
          continue
        }
        case 'FieldInitializerList':
          add(node, 'do', 'Set', 'Fills in ' + list(node.getChildren('PropertyName').map(item => code(read.text(item)))) + '.')
          continue
        case 'GotoStatement':
          add(node, 'do', 'Jump', 'Jumps to ' + code(read.text(node.firstChild!)) + '.')
          continue
        case 'LabeledStatement':
          add(node, 'do', 'Mark', code(read.text(node)) + ' starts here.')
          continue
        case 'SwitchBreak':
          add(node, 'do', 'Leave', 'Leaves this case.')
          continue
        case 'PreprocDirective': {
          const [, word, rest] = /^#\s*(\w+)\s*([^]*)/.exec(read.text(node)) ?? []
          if (/^if|^elif/.test(word)) add(node, 'check', 'Build', 'The next part is only built ' + (word === 'ifndef' ? 'without ' : 'with ') + code(read.short(rest, 40)) + '.')
          else if (word === 'else') add(node, 'check', 'Build', 'Otherwise, this part is built instead.')
          continue
        }
        case 'EchoStatement':
          add(node, 'do', 'Show', 'Prints ' + code(read.short(read.text(node).replace(/^echo\s*|;$/g, ''), 50)) + '.')
          continue
      }
      const run = read.action(node)
      if (run === null) continue
      const value = node.getChild('Expression')
      const target = value?.name === 'AssignmentExpression' || value?.name === 'PostfixExpression' ? value.firstChild : undefined
      const given = value?.name === 'AssignmentExpression' ? value.lastChild : undefined
      const callee = given?.name === 'CallExpression' && called(given)
      if (target && callee) add(node, 'do', 'Set', 'Sets ' + brief(target) + ' from ' + code(callee) + '.')
      // Counting up and filling in local names is too small to be a step of its own.
      else if (target && simple.test(read.text(target))) continue
      else add(node, 'do', target ? 'Change' : 'Run', run ? sentence(run) : 'Runs ' + brief(node) + '.')
    }
  }

  walk(read.statements(body))
  return steps
}

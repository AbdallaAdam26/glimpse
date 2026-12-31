import type { BlockContext } from '../editor/blockContext'
import type { BranchFlow } from '../editor/branchFlow'

type Step = { title: string; detail: string; line: number; end?: number }
type Guide = { title?: string; intro: string; steps?: Step[]; timeline?: boolean; branches?: boolean }

function expiryGuide(block: BlockContext, [lookup, check, numeric, comparison]: number[]): Guide {
  const call = block.facts.find(f => f.kind === 'call' && f.line === lookup)
  const session = call?.label === 'readCache' && /session/i.test(block.name)
  return {
    title: session ? 'Is the saved session still valid?' : 'Is the value still valid?',
    intro: session ? 'The session needs an expiration time later than the current time.'
      : 'The function returns true only if the expiration time is still in the future.',
    steps: [
      { title: session ? 'Look up the session' : 'Look up the value', line: lookup,
        detail: session ? 'The key identifies a saved session in the cache.'
          : call ? 'The function checks the result of ' + call.label + '.' : 'The function checks the result of the lookup.' },
      { title: 'Check the expiry', line: check, end: numeric,
        detail: 'The lookup must return an object with a numeric expiresAt field.' },
      { title: 'Compare the times', line: comparison,
        detail: 'At the exact expiration time, the check already fails.' },
    ],
    timeline: true,
  }
}

function outcome({label, kind}: BranchFlow['fallback']) {
  const result = label.replace(/^(return|throw|raise)\b\s*/, '').replace(/;$/, '').trim()
  if (kind === 'throw') return 'Raises an error'
  if (!result) return 'Returns without a value'
  const call = /^([\w$.]+)\([^()]*\)$/.exec(result)
  if (call) return 'Returns the result of ' + call[1]
  if (result.length > 42) return 'Returns the calculated value'
  return 'Returns ' + result
}

const comparisons: Record<string, string> = {
  '>': 'is greater than', '<': 'is less than', '>=': 'is at least', '<=': 'is at most',
  '===': 'strictly equals', '!==': 'does not strictly equal',
}

function conditionTitle(test: string) {
  const negated = /^!([a-zA-Z_$][\w$.]*)$/.exec(test)
  if (negated) return 'If ' + negated[1] + ' is falsy'
  const match = /^([a-zA-Z_$][\w$.]*)\s*(===|!==|>=?|<=?)\s*([\w$.]+)$/.exec(test)
  return match ? 'If ' + match[1] + ' ' + comparisons[match[2]] + ' ' + match[3] : 'If ' + test
}

function branchGuide(flow: BranchFlow, summary?: string): Guide {
  const { form, guards, fallback, subject } = flow
  if (form === 'jsonParse') return {
    title: 'What happens if parsing fails?',
    intro: summary ?? 'The function tries to read JSON and handles a parsing error.',
    steps: [
      { title: 'Parsing succeeds', detail: 'Returns the parsed value, even if it is null or false.', line: guards[0].line },
      { title: 'Parsing throws', detail: outcome(fallback) + '.', line: fallback.line },
    ],
    branches: true,
  }
  const cases = form === 'switch' || form === 'match' || form === 'pythonMatch'
  const steps = guards.map(({condition, exit, line}) => {
    const test = cases ? 'Match ' + condition : conditionTitle(condition)
    return { title: test, detail: outcome(exit) + '.', line, end: exit.line }
  })
  return {
    title: cases ? 'Which case matches?' : 'What determines the result?',
    intro: summary ?? (cases ? 'The first matching case for ' + subject + ' determines the outcome.'
      : 'Checks run in order. The first one that passes determines the result.'),
    steps: [...steps, { title: 'Otherwise', detail: outcome(fallback) + '.', line: fallback.line }],
    branches: true,
  }
}

export function editorialGuide(block: BlockContext, expiryLines?: number[]): Guide {
  if (block.partial || block.rangesPartial) {
    return { intro: 'Only part of this block is available. Check the source for the full behavior.' }
  }
  if (expiryLines?.length === 4) return expiryGuide(block, expiryLines)
  const summary = block.summary?.text
  if (block.branchFlow?.guards.length) return branchGuide(block.branchFlow, summary)
  if (!summary && block.documentation) return { title: 'From the documentation', intro: block.documentation }
  const behaviors = block.insights?.filter(row => row.kind === 'behavior' && row.text !== summary) ?? []
  if (summary || behaviors.length) {
    return {
      intro: summary || behaviors[0].text,
      steps: behaviors.slice(summary ? 0 : 1, 4).map(row => ({
        line: row.line, title: 'Behavior on line ' + row.line, detail: row.text,
      })),
    }
  }
  const calls = [...new Set(block.facts.filter(f => f.kind === 'call').map(f => f.label))]
  if (calls.length) return { intro: 'This block contains calls to ' + calls.slice(0, 3).join(', ') +
    (calls.length > 3 ? ' and other functions.' : '.') }
  return { intro: 'No local explanation is available for this block.' }
}

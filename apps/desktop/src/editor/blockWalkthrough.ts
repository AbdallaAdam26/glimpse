import type { BlockContext } from './blockContext'
import { factOffset } from './callSite'
import { callerExcerpt } from './callerSites'
import { explanationSource } from './explanationSource'
import { jsExceptionSteps } from './jsExceptionSteps'
import { pythonExceptionSteps, type PythonClause } from './pythonExceptionSteps'
import { rustWalkthrough, type RustStep } from './rustWalkthrough'
import { walkthroughLoops } from './walkthroughLoops'
import { walkthroughDefaults } from './walkthroughDefaults'

type Fact = BlockContext['facts'][number] | ReturnType<typeof walkthroughDefaults>[number] | PythonClause | RustStep
type Step = { line: number; excerpt: string; description: string }

function describe(facts: Fact[]) {
  const calls = facts.filter(fact => fact.kind === 'call')
  const parts = new Set<string>()
  for (const fact of facts) {
    const { kind, label } = fact
    switch (kind) {
      case 'rust':
      case 'clause': parts.add(fact.description); break
      case 'default':
        parts.add(label === '??' ? '?? falls back only for null or undefined' : '|| falls back for any falsy value')
        break
      case 'guard': parts.add('Guard condition'); break
      case 'return': parts.add('Return'); break
      case 'throw': parts.add(/^raise\b/.test(label) ? 'Raise' : 'Throw'); break
      case 'await': parts.add('Await'); break
      case 'call':
        if (calls.length > 1) parts.add(calls.length + ' calls')
        else if (label.length <= 48 && /^[\p{ID_Start}_$][\p{ID_Continue}$.]*$/u.test(label)) parts.add('Call to ' + label)
        else parts.add('Function call')
    }
  }
  return [...parts].join(' · ')
}

export function blockWalkthrough(path: string, text: string, block: BlockContext): Step[] {
  if (!Array.isArray(block?.facts) || block.facts.length > 32) return []
  const snapshot = explanationSource(path, text, block)
  if (!snapshot) return []

  const clauses = pythonExceptionSteps(block)
  const jsClauses = jsExceptionSteps(block)
  if (clauses === null || jsClauses === null) return []
  const groups = new Map<number, Fact[]>()
  const headers = [...jsClauses, ...walkthroughLoops(block)].sort((a, b) => a.from - b.from)
  for (const fact of [...clauses, ...headers, ...rustWalkthrough(block), ...block.facts, ...walkthroughDefaults(block)]) {
    if (!fact || fact.kind === 'import' || !Number.isSafeInteger(fact.line) ||
        fact.line < snapshot.line || fact.line > block.endLine ||
        typeof fact.label !== 'string' || fact.label.length > 100 || !fact.label.trim()) continue
    const group = groups.get(fact.line) ?? []
    group.push(fact)
    groups.set(fact.line, group)
  }

  if (groups.size < 2) return []
  const steps: Step[] = []
  let line = snapshot.line
  for (const match of snapshot.source.matchAll(/[^\n]+|\n/g)) {
    const part = match[0]
    if (part === '\n') {
      line++
      continue
    }
    const group = groups.get(line)
    if (!group) continue
    const row = part.trim()
    if (!row) continue
    const start = snapshot.from + match.index + part.length - part.trimStart().length
    const matches = group.filter(fact => {
      const from = 'from' in fact ? fact.from : factOffset(fact)
      return from !== undefined && from >= start && row.startsWith(fact.label.split('\n', 1)[0].trim(), from - start)
    })
    const description = describe(matches)
    if (!description) continue
    const marker = matches.find(fact => 'from' in fact) ?? matches[0]
    const from = 'from' in marker ? marker.from : factOffset(marker)
    if (from === undefined) continue
    steps.push({ line, excerpt: callerExcerpt(row, from - start), description })
    if (steps.length === 12) break
  }
  return steps.length >= 2 ? steps : []
}

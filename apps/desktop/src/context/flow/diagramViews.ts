import { incomingCalls } from '../../editor/incomingCalls'
import { relativeSource } from '../peek'
import type { BlockContext } from '../../editor/blockContext'
import { isPython, isRust, supportsAnalysis } from '../../editor/languages'

function supported({ branchFlow, line, endLine, partial, rangesPartial }: BlockContext) {
  if (!branchFlow?.guards.length) return
  if (branchFlow.form === 'jsonParse') {
    const [guard] = branchFlow.guards
    if (partial || rangesPartial || !branchFlow.subject || branchFlow.guards.length !== 1 || guard.before?.length ||
        guard.exit.kind !== 'return' || guard.line !== guard.exit.line || branchFlow.fallback.kind !== 'return') return
  }
  if ((branchFlow.form === 'switch' || branchFlow.form === 'match' || branchFlow.form === 'pythonMatch')
    && (!branchFlow.subject || branchFlow.guards.length > 4)) return
  const valid = (at: number) => Number.isInteger(at) && at >= line && at <= endLine
  let previous = line
  let bindings = 0
  for (const guard of branchFlow.guards) {
    for (const binding of guard.before ?? []) {
      if (++bindings > 4 || !binding.label || !valid(binding.line) || binding.line < previous) return
      previous = binding.line
    }
    if (!guard.condition || !guard.exit.label || !valid(guard.line) || !valid(guard.exit.line)
      || guard.line < previous || guard.exit.line < guard.line) return
    previous = guard.exit.line
  }
  const last = branchFlow.fallback
  if (last.label && valid(last.line) && last.line >= previous) return branchFlow
}

export function diagramViews(path: string, block: BlockContext, workspace: boolean, preferDirect = false) {
  const calls = block.facts.some(item => item.kind === 'call')
  const branches = supported(block)
  const rust = isRust(path)
  const dependencies = workspace && block.imports?.some(item => relativeSource(path, item.specifier))
  const flowFirst = !calls && (rust || isPython(path))
  const incoming = incomingCalls(block)
  const callersOnly = flowFirst && !branches && !dependencies
  const choices = callersOnly || (rust && !calls) ? [] : ['Relationships']
  const hasPath = rust
    ? block.kind === 'function' && block.facts.some(item => item.kind === 'call' && item.targetLine !== undefined)
    : supportsAnalysis(path) && calls && !/\.pyi$/i.test(path)
  if (hasPath) choices.push('Call path')
  if (branches) choices.push('Flow')
  if (dependencies) choices.push('Dependencies')
  if (incoming.sites.length) choices.push('Callers')
  if (!choices.length) return
  const relationships = calls || block.facts.some(item => item.kind === 'import')
  const initial = branches && (flowFirst || !relationships) ? 'Flow' : choices[0]
  const direct = initial === 'Relationships' && !relationships
    ? choices.find(choice => choice !== 'Relationships' && choice !== 'Dependencies')
    : initial
  return { branches, incoming, choices, initial: preferDirect && direct ? direct : initial, direct }
}

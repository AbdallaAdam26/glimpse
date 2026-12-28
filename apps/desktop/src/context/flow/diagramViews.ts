import { relativeSource } from '../peek'
import type { BlockContext } from '../../editor/blockContext'
import { isPython, isRust, supportsAnalysis } from '../../editor/languages'

function supported({ branchFlow, line, endLine }: BlockContext) {
  if (!branchFlow?.guards.length) return
  const valid = (at: number) => Number.isInteger(at) && at >= line && at <= endLine
  let previous = line
  for (const guard of branchFlow.guards) {
    if (!guard.condition || !guard.exit.label || !valid(guard.line) || !valid(guard.exit.line)
      || guard.line < previous || guard.exit.line < guard.line) return
    previous = guard.exit.line
  }
  const last = branchFlow.fallback
  if (last.label && valid(last.line) && last.line >= previous) return branchFlow
}

export function diagramViews(path: string, block: BlockContext, workspace: boolean) {
  const calls = block.facts.some(item => item.kind === 'call')
  const branches = supported(block)
  const rust = isRust(path)
  const dependencies = workspace && block.imports?.some(item => relativeSource(path, item.specifier))
  const flowFirst = !calls && (rust || isPython(path))
  if (flowFirst && !branches && !dependencies) return
  const choices = rust && !calls ? [] : ['Relationships']
  const hasPath = rust
    ? block.kind === 'function' && block.facts.some(item => item.kind === 'call' && item.targetLine !== undefined)
    : supportsAnalysis(path) && calls && !/\.pyi$/i.test(path)
  if (hasPath) choices.push('Call path')
  if (branches) choices.push('Flow')
  if (dependencies) choices.push('Dependencies')
  return { branches, choices, initial: flowFirst && branches ? 'Flow' : 'Relationships' }
}

import type { BlockContext } from '../editor/blockContext'
import { identifier, sourceExtension } from '../editor/modulePaths'

const unsupported = new Set(['true', 'false', 'null', 'this', 'super', 'undefined', 'Infinity', 'NaN'])

function operand(value: string) {
  if (identifier.test(value)) return !unsupported.has(value)
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return false
  const number = Number(value)
  return Math.abs(number) <= Number.MAX_SAFE_INTEGER && String(number) === value
}

export function comparisonBoundary(path: string, block: BlockContext, step: { line: number; excerpt: string }) {
  const flow = block.branchFlow
  if (!sourceExtension.test(path) || block.partial || block.rangesPartial || !flow || flow.form || !flow.guards.length) return
  const { fallback } = flow
  if (fallback.kind !== 'return' || fallback.line !== step.line || fallback.label !== step.excerpt) return
  const match = /^return[ \t]+([^\s<>]+)[ \t]*([<>]=?)[ \t]*([^\s<>;]+)[ \t]*;?$/.exec(fallback.label)
  if (!match || !operand(match[1]) || !operand(match[3])) return
  return match[2].endsWith('=') ? 'The check includes equality.' : 'The check excludes equality.'
}

import type { BlockContext } from './blockContext'

type Fact = BlockContext['facts'][number]
export type CallTarget = { line: number, offset: number }
const sites = new WeakMap<Fact, { from: number, to: number, targetOffset?: number }>()

export function locatedFact(fact: Fact, from: number, to: number, targetOffset = fact.targetOffset) {
  if (fact.kind === 'call' && fact.targetLine !== undefined) sites.set(fact, { from, to, targetOffset })
  return fact
}

export function callSite(fact: Fact) {
  return sites.get(fact)
}

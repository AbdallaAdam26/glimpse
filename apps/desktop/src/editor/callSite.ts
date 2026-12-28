import type { BlockContext } from './blockContext'

type Fact = BlockContext['facts'][number]
const sites = new WeakMap<Fact, { from: number, to: number }>()

export function locatedFact(fact: Fact, from: number, to: number) {
  if (fact.kind === 'call' && fact.targetLine !== undefined) sites.set(fact, { from, to })
  return fact
}

export function callSite(fact: Fact) {
  return sites.get(fact)
}

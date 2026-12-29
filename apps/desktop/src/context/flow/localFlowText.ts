import type { BlockContext } from '../../editor/blockContext'
import { factOffset } from '../../editor/callSite'
import { explanationSource } from '../../editor/explanationSource'
import { sourceExtension } from '../../editor/modulePaths'

export function localFlowText(path: string, text: string, block: BlockContext) {
  const { branchFlow: flow, summary, insights, facts } = block
  if (!flow || flow.form || !sourceExtension.test(path) || (!summary && !insights?.length)) return
  const { guards, fallback } = flow
  if (fallback.column !== undefined || guards.some(({ column, exit }, i) =>
    column !== undefined || exit.column !== undefined || exit.line >= (guards[i + 1] ?? fallback).line)) return

  const snapshot = explanationSource(path, text, block)
  if (!snapshot) return

  const { from, source } = snapshot
  function verified(fact: BlockContext['facts'][number]) {
    const offset = factOffset(fact)
    return offset !== undefined && offset >= from && source.startsWith(fact.label, offset - from)
  }

  const guide = summary?.line === guards[0].line ? summary.text : undefined
  const reasons = guards.map(({ line, condition, exit, before }) => {
    if (exit.kind !== 'return' || before?.some(step => step.line === line)) return
    const rows = insights?.filter(item => item.kind === 'behavior' && item.line === line)
    if (rows?.length !== 1 || rows[0].text === guide) return
    const sites = facts.filter(fact => fact.line === line || fact.line === exit.line)
    const [test, result] = sites
    if (sites.length !== 2 || test.kind !== 'guard' || test.line !== line || !verified(test)) return
    if (test.label.slice(test.label.indexOf('(') + 1, -1).trim() !== condition) return
    if (result.kind !== exit.kind || result.line !== exit.line || result.label !== exit.label || !verified(result)) return
    return rows[0].text
  })
  return { guide, reasons }
}

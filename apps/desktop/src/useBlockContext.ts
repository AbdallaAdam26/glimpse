import { useCallback, useLayoutEffect, useState } from 'react'
import type { BlockContext } from './editor/blockContext'
import type { SummaryHint } from './editor/summaryButton'
import type { Origin } from './context/flow/useCallPathReturn'
import type { Observation } from './navigation/blockChoices'

type HintTarget = { name?: string; line: number; offset: number; hint: SummaryHint & { kind?: 'strength' | 'tradeoff' } }

function matchesDeclaration(block: BlockContext, { name, line, offset }: HintTarget) {
  const ranges = block.sourceRanges?.filter(item => item.kind === 'block')
  if (ranges?.length !== 1 || (name !== undefined && name !== block.name)) return false
  const [range] = ranges
  return range.from <= offset && offset < range.to &&
    line >= block.line && line < block.line + block.signature.split('\n').length
}

export function useBlockContext(enabled: boolean, jump: (line: number, offset?: number) => void, travels = 0) {
  const [block, setBlock] = useState<BlockContext | null>(null)
  const [expanded, setExpanded] = useState<'strength' | 'tradeoff'>()
  const [target, setTarget] = useState<HintTarget>()
  const [origins, setOrigins] = useState<Origin[]>([])

  const onContextChange = useCallback((next: BlockContext | null) => {
    setBlock(next)
    setExpanded(undefined)
  }, [])

  useLayoutEffect(() => {
    setTarget(undefined)
    setExpanded(undefined)
  }, [travels])

  useLayoutEffect(() => {
    if (!enabled) {
      setBlock(null)
      setTarget(undefined)
    }
  }, [enabled])

  useLayoutEffect(() => {
    if (!target || !block) return
    setTarget(undefined)
    if (block.partial || block.rangesPartial || !matchesDeclaration(block, target)) return
    const { hint } = target
    const kind = hint.kind ?? 'tradeoff'
    if (block.insights?.some(item => item.kind === kind && item.line === hint.line && item.text === hint.text)) {
      setExpanded(kind)
    }
  }, [target, block])

  function request(next?: HintTarget) {
    setExpanded(undefined)
    setTarget(next)
    if (next) setBlock(current => current && matchesDeclaration(current, next) ? current : null)
  }

  function reset(expand = false) {
    setTarget(undefined)
    setExpanded(expand ? 'tradeoff' : undefined)
    if (origins.length) setOrigins([])
  }

  function openFileSummary(line: number, offset: number, hint?: SummaryHint) {
    reset()
    if (hint) request({ line, offset, hint })
    jump(line, offset)
  }

  function invalidate() {
    setBlock(null)
    reset()
  }

  function follow(target: number, origin: number | Origin, offset?: number, originOffset?: number, observation?: Observation) {
    request(observation)
    const entry = typeof origin === 'number' ? { line: origin, offset: originOffset } : origin
    setOrigins(previous => [...previous, entry])
    jump(target, offset)
  }

  function evidence(line: number) {
    if (block && (line < block.line || line > block.endLine)) follow(line, block.line)
    else jump(line)
  }

  function back() {
    request()
    const origin = origins[origins.length - 1]
    jump(origin.line, origin.offset)
    setOrigins(lines => lines.slice(0, -1))
    return origin
  }

  return {
    block, expandTradeoffs: expanded === 'tradeoff', expandStrengths: expanded === 'strength',
    onContextChange: enabled ? onContextChange : undefined,
    invalidate, reset, openFileSummary, follow, evidence, back: origins.length ? back : undefined,
  }
}

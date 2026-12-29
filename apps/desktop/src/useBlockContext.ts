import { useCallback, useLayoutEffect, useState } from 'react'
import type { BlockContext } from './editor/blockContext'
import type { SummaryHint } from './editor/summaryButton'

type FileHint = { line: number; offset: number; hint: SummaryHint }

function matchesDeclaration(block: BlockContext, { line, offset }: FileHint) {
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  return range && range.from <= offset && offset < range.to &&
    line >= block.line && line < block.line + block.signature.split('\n').length
}

export function useBlockContext(enabled: boolean, jump: (line: number, offset?: number) => void) {
  const [block, setBlock] = useState<BlockContext | null>(null)
  const [expandTradeoffs, setExpandTradeoffs] = useState(false)
  const [fileHint, setFileHint] = useState<FileHint>()
  const [origins, setOrigins] = useState<{ line: number; offset?: number }[]>([])

  const onContextChange = useCallback((next: BlockContext | null) => {
    setBlock(next)
    setExpandTradeoffs(false)
  }, [])

  useLayoutEffect(() => {
    if (!enabled) {
      setBlock(null)
      setFileHint(undefined)
    }
  }, [enabled])

  useLayoutEffect(() => {
    if (!fileHint || !block) return
    setFileHint(undefined)
    if (block.partial || block.rangesPartial || !matchesDeclaration(block, fileHint)) return
    const { hint } = fileHint
    if (block.insights?.some(item => item.kind === 'tradeoff' && item.line === hint.line && item.text === hint.text)) {
      setExpandTradeoffs(true)
    }
  }, [fileHint, block])

  function reset(expand = false) {
    setFileHint(undefined)
    setExpandTradeoffs(expand)
    if (origins.length) setOrigins([])
  }

  function openFileSummary(line: number, offset: number, hint?: SummaryHint) {
    reset()
    if (hint) {
      const target = { line, offset, hint }
      setBlock(current => current && matchesDeclaration(current, target) ? current : null)
      setFileHint(target)
    }
    jump(line, offset)
  }

  function invalidate() {
    setBlock(null)
    reset()
  }

  function follow(target: number, origin: number, offset?: number, originOffset?: number) {
    setOrigins(previous => [...previous, { line: origin, offset: originOffset }])
    jump(target, offset)
  }

  function evidence(line: number) {
    if (block && (line < block.line || line > block.endLine)) follow(line, block.line)
    else jump(line)
  }

  function back() {
    const { line, offset } = origins[origins.length - 1]
    jump(line, offset)
    setOrigins(lines => lines.slice(0, -1))
  }

  return {
    block, expandTradeoffs, onContextChange: enabled ? onContextChange : undefined,
    invalidate, reset, openFileSummary, follow, evidence, back: origins.length ? back : undefined,
  }
}

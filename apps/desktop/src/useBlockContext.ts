import { useCallback, useLayoutEffect, useState } from 'react'
import type { BlockContext } from './editor/blockContext'

export function useBlockContext(enabled: boolean, jump: (line: number, offset?: number) => void) {
  const [block, setBlock] = useState<BlockContext | null>(null)
  const [expandTradeoffs, setExpandTradeoffs] = useState(false)
  const [origins, setOrigins] = useState<number[]>([])

  const onContextChange = useCallback((next: BlockContext | null) => {
    setBlock(next)
    setExpandTradeoffs(false)
  }, [])

  useLayoutEffect(() => {
    if (!enabled) setBlock(null)
  }, [enabled])

  function reset(expand = false) {
    setExpandTradeoffs(expand)
    if (origins.length) setOrigins([])
  }

  function invalidate() {
    setBlock(null)
    reset()
  }

  function follow(target: number, origin: number, offset?: number) {
    setOrigins(lines => [...lines, origin])
    jump(target, offset)
  }

  function evidence(line: number) {
    if (block && (line < block.line || line > block.endLine)) follow(line, block.line)
    else jump(line)
  }

  function back() {
    jump(origins[origins.length - 1])
    setOrigins(lines => lines.slice(0, -1))
  }

  return {
    block, expandTradeoffs, onContextChange: enabled ? onContextChange : undefined,
    invalidate, reset, follow, evidence, back: origins.length ? back : undefined,
  }
}

import { useLayoutEffect, useState } from 'react'
import type { BlockContext } from './editor/blockContext'

export function useBlockContext(enabled: boolean, jump: (line: number, offset?: number) => void) {
  const [block, setBlock] = useState<BlockContext | null>(null)
  const [origins, setOrigins] = useState<number[]>([])

  useLayoutEffect(() => {
    if (!enabled) setBlock(null)
  }, [enabled])

  function clearBack() {
    if (origins.length) setOrigins([])
  }

  function invalidate() {
    setBlock(null)
    clearBack()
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

  return { block, onContextChange: enabled ? setBlock : undefined, invalidate, clearBack, follow, evidence, back: origins.length ? back : undefined }
}

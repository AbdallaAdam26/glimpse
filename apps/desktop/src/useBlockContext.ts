import { useCallback, useState } from 'react'
import type { BlockContext } from './editor/blockContext'

export function useBlockContext(onChange: (text: string) => void, jump: (line: number) => void) {
  const [block, setBlock] = useState<BlockContext | null>(null)
  const [origins, setOrigins] = useState<number[]>([])

  const reset = useCallback(() => {
    setBlock(null)
    setOrigins([])
  }, [])

  const change = useCallback((text: string) => {
    reset()
    onChange(text)
  }, [onChange, reset])

  function follow(target: number, origin: number) {
    setOrigins(lines => [...lines, origin])
    jump(target)
  }

  function evidence(line: number) {
    if (block && (line < block.line || line > block.endLine)) follow(line, block.line)
    else jump(line)
  }

  function back() {
    jump(origins[origins.length - 1])
    setOrigins(lines => lines.slice(0, -1))
  }

  return { block, setBlock, change, reset, follow, evidence, back: origins.length ? back : undefined }
}

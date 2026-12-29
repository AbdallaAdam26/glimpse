import { useLayoutEffect, useMemo, useState } from 'react'
import type { BlockContext } from '../editor/blockContext'
import { blockWalkthrough } from '../editor/blockWalkthrough'

export function useWalkthroughCommand(checking: boolean, path: string, text: string, block: BlockContext | null, open: () => void) {
  const available = useMemo(() => checking && block && blockWalkthrough(path, text, block).length >= 2,
    [checking, path, text, block])
  const [request, setRequest] = useState<{ id: number; block?: BlockContext }>({ id: 0 })

  useLayoutEffect(() => {
    if (request.block) setRequest({ id: request.id })
  }, [request])

  function start() {
    if (!available || !block) return
    setRequest(previous => ({ id: previous.id + 1, block }))
    open()
  }

  return { start: available ? start : undefined, request }
}

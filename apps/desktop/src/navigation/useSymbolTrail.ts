import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { OutlineItem } from '../editor/outline'
import type { ReadingPosition } from '../editor/readingPosition'

export function useSymbolTrail(enabled: boolean, remember?: (position: ReadingPosition) => void, trackLevel = false) {
  const tracking = enabled || trackLevel
  const [items, setItems] = useState<OutlineItem[]>()
  const [outline, setOutline] = useState(false)
  const unpinned = useRef<ReadingPosition | undefined>(undefined)
  const report = useCallback((position: ReadingPosition) => {
    unpinned.current = remember ? undefined : position
    remember?.(position)
    setOutline(position.level === 1)
  }, [remember])
  useLayoutEffect(() => {
    if (remember && unpinned.current) remember(unpinned.current)
    if (remember || !tracking) unpinned.current = undefined
  }, [remember, tracking])

  const visible = enabled && !outline
  useLayoutEffect(() => {
    if (!visible) setItems(undefined)
  }, [visible])

  return {
    outline,
    items: enabled ? items ?? [] : undefined,
    props: {
      onPositionChange: tracking || remember ? report : undefined,
      onSymbolTrailChange: visible ? setItems : undefined,
    },
  }
}

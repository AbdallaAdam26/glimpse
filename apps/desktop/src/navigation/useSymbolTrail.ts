import { useCallback, useLayoutEffect, useState } from 'react'
import type { OutlineItem } from '../editor/outline'
import type { ReadingPosition } from '../editor/readingPosition'
import type { ReadingVisit } from './readingVisit'

export function useSymbolTrail(enabled: boolean, trackLevel: boolean, visit?: ReadingVisit, pin?: ReadingVisit) {
  const tracking = enabled || trackLevel
  const [items, setItems] = useState<OutlineItem[]>()
  const [outline, setOutline] = useState(false)
  const report = useCallback((position: ReadingPosition) => {
    visit?.remember(position)
    pin?.remember(position)
    setOutline(position.level === 1)
  }, [visit, pin])

  const visible = enabled && !outline
  useLayoutEffect(() => {
    if (!visible) setItems(undefined)
  }, [visible])

  return {
    outline,
    items: enabled ? items ?? [] : undefined,
    props: {
      onPositionChange: tracking || visit ? report : undefined,
      onSymbolTrailChange: visible ? setItems : undefined,
    },
  }
}

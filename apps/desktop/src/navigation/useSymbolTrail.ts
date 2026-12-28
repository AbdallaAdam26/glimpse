import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { OutlineItem } from '../editor/outline'
import type { ReadingPosition } from '../editor/readingPosition'
import type { ReadingVisit } from './readingVisit'

export function useSymbolTrail(enabled: boolean, trackLevel: boolean, visit?: ReadingVisit, pin?: ReadingVisit, inspecting = false) {
  const tracking = enabled || trackLevel || inspecting
  const latest = useRef<ReadingPosition>(undefined)
  const [position, setPosition] = useState<ReadingPosition>()
  useLayoutEffect(() => {
    if (inspecting) setPosition(latest.current)
  }, [inspecting])
  const [items, setItems] = useState<OutlineItem[]>()
  const [outline, setOutline] = useState(false)
  const report = useCallback((position: ReadingPosition) => {
    latest.current = position
    if (inspecting) setPosition(position)
    visit?.remember(position)
    pin?.remember(position)
    setOutline(position.level === 1)
  }, [visit, pin, inspecting])

  const visible = enabled && !outline
  useLayoutEffect(() => {
    if (!visible) setItems(undefined)
  }, [visible])

  return {
    outline, position,
    items: enabled ? items ?? [] : undefined,
    props: {
      onPositionChange: tracking || visit ? report : undefined,
      onSymbolTrailChange: visible ? setItems : undefined,
    },
  }
}

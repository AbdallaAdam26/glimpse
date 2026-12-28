import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { OutlineItem } from '../editor/outline'
import type { ReadingPosition } from '../editor/readingPosition'
import type { ReadingVisit } from './readingVisit'

export function useSymbolTrail(enabled: boolean, trackLevel: boolean, visit?: ReadingVisit, pin?: ReadingVisit, inspecting = false) {
  const tracking = enabled || trackLevel || inspecting
  const latest = useRef<number>(undefined)
  const [line, setLine] = useState<number>()
  useLayoutEffect(() => {
    if (inspecting) setLine(latest.current)
  }, [inspecting])
  const [items, setItems] = useState<OutlineItem[]>()
  const [outline, setOutline] = useState(false)
  const report = useCallback((position: ReadingPosition) => {
    latest.current = position.line
    if (inspecting) setLine(position.line)
    visit?.remember(position)
    pin?.remember(position)
    setOutline(position.level === 1)
  }, [visit, pin, inspecting])

  const visible = enabled && !outline
  useLayoutEffect(() => {
    if (!visible) setItems(undefined)
  }, [visible])

  return {
    outline, line,
    items: enabled ? items ?? [] : undefined,
    props: {
      onPositionChange: tracking || visit ? report : undefined,
      onSymbolTrailChange: visible ? setItems : undefined,
    },
  }
}

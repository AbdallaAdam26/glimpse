import { useState } from 'react'
import { supportsAnalysis, supportsReading } from '../editor/languages'
import type { EditorAction } from '../editor/editorActions'
import type { OutlineItem } from '../editor/outline'

export function useReaderNavigation(path: string, expanded: boolean) {
  const supported = supportsReading(path)
  const canInspect = supportsAnalysis(path)
  const [locations, setLocations] = useState({ canBack: false, canForward: false })
  const [command, setCommand] = useState<{ action: EditorAction; requestId: number }>()
  const [travels, setTravels] = useState(0)
  const [picking, setPicking] = useState(false)
  const [items, setItems] = useState<OutlineItem[]>()

  function editor(action: EditorAction) {
    if (action === 'back' || action === 'forward') setTravels(count => count + 1)
    setCommand(last => ({ action, requestId: (last?.requestId ?? 0) + 1 }))
  }

  function symbols() {
    if (!expanded) setItems(undefined)
    setPicking(true)
  }

  return {
    actions: { editor, canInspect, ...locations, symbols: supported ? symbols : undefined },
    props: { command, onLocationChange: setLocations, onOutlineChange: expanded || picking ? setItems : undefined },
    travels, picking, items, close: () => setPicking(false),
    invalidate: () => setItems(undefined),
  }
}

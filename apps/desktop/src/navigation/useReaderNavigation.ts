import { useState } from 'react'
import type { EditorAction } from '../editor/editorActions'
import type { OutlineItem } from '../editor/outline'

export function useReaderNavigation(path: string, expanded: boolean) {
  const [locations, setLocations] = useState({ canBack: false, canForward: false })
  const [command, setCommand] = useState<{ action: EditorAction; requestId: number }>()
  const [travels, setTravels] = useState(0)
  const [picking, setPicking] = useState(false)
  const [items, setItems] = useState<OutlineItem[]>()
  const supported = /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(path)

  function editor(action: EditorAction) {
    if (action === 'back' || action === 'forward') setTravels(count => count + 1)
    setCommand(last => ({ action, requestId: (last?.requestId ?? 0) + 1 }))
  }

  function symbols() {
    if (!expanded) setItems(undefined)
    setPicking(true)
  }

  return {
    actions: { editor, ...locations, symbols: supported ? symbols : undefined },
    props: { command, onLocationChange: setLocations, onOutlineChange: expanded || picking ? setItems : undefined },
    supported, travels, picking, items, close: () => setPicking(false),
    invalidate: () => setItems(undefined),
  }
}

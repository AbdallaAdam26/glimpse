import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { EditorView } from '@codemirror/view'
import { callerExcerpt } from './callerSites'
import { locationHistory, type JumpHistoryItem } from './locationHistory'
import { restoreLocation } from './navigation'

type Resume = (command: (view: EditorView) => void) => void

function items(view: EditorView, active: () => boolean, resume: Resume) {
  const { doc } = view.state
  const history = view.state.field(locationHistory)
  const result: JumpHistoryItem[] = []
  let consumed = false
  const current = () => active() && view.dom.isConnected && view.state.doc === doc &&
    view.state.field(locationHistory, false) === history
  for (const direction of ['back', 'forward'] as const) {
    const stack = history[direction]
    for (let distance = 1; distance <= stack.length; distance++) {
      const { head } = stack[stack.length - distance].selection.main
      const row = doc.lineAt(head)
      const column = head - row.from + 1
      const excerpt = callerExcerpt(row.text, column - 1).replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ').trim()
      result.push({
        direction, distance, line: row.number, column, excerpt,
        restore() {
          if (consumed || !current()) return false
          consumed = true
          let restored = false
          resume(target => {
            if (target === view && current()) restored = restoreLocation(view, direction, distance)
          })
          return restored
        },
      })
    }
  }
  return result
}

export function useJumpHistory(editor: RefObject<EditorView | null>, refresh: RefObject<(() => void) | undefined>,
  resume: Resume, report?: (items: JumpHistoryItem[]) => void) {
  const latest = useRef(resume)
  useLayoutEffect(() => { latest.current = resume })
  useLayoutEffect(() => {
    const view = editor.current
    if (!report || !view) return
    const publish = () => {
      report(items(view, () => refresh.current === publish, command => latest.current(command)))
    }
    refresh.current = publish
    publish()
    return () => { refresh.current = undefined }
  }, [editor, refresh, report])
}

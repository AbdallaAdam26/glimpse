import { useLayoutEffect, useRef, type RefObject } from 'react'
import { matchTarget, selectTarget, type TargetRequest } from './textTarget'
import type { EditorView } from '@codemirror/view'
import { recordJump } from './locationHistory'

export type SearchHitProps = {
  searchHit?: TargetRequest
  onSearchHitResult?: (requestId: number, error?: string) => void
}

const stale = 'The search result no longer matches this buffer. Search again.'

export function useSearchHit(
  editor: RefObject<EditorView | null>,
  jump: (command: (view: EditorView) => void) => void,
  { searchHit, onSearchHitResult }: SearchHitProps,
) {
  const last = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (!searchHit || !editor.current || searchHit.requestId === last.current) return
    const { requestId } = searchHit
    last.current = requestId
    const { doc } = editor.current.state
    const selection = matchTarget(doc, searchHit, stale)
    if (typeof selection === 'string') return void onSearchHitResult?.(requestId, selection)
    if (editor.current.composing) return void onSearchHitResult?.(requestId, 'Finish typing before opening this result.')
    jump(view => {
      if (view.state.doc !== doc) return onSearchHitResult?.(requestId, stale)
      selectTarget(view, selection, recordJump(view, selection))
      onSearchHitResult?.(requestId)
    })
  }, [searchHit?.requestId])
}

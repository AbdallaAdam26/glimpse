import { useLayoutEffect, useMemo, useRef } from 'react'
import { standardKeymap } from '@codemirror/commands'
import { gotoLine, search, searchKeymap } from '@codemirror/search'
import { EditorView, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view'
import type { BlockContext } from './blockContext'
import { isolatedSource } from './contextSnapshot'
import { lineEndings } from './endings'
import { dispatchSafely } from './folds'
import { readingLanguage } from './languages'
import { sourceAccess } from './sourceAccess'
import { syntaxColors } from './syntaxColors'
import './editor.css'

type Props = {
  path: string
  text: string
  block: BlockContext
  onJump: (line: number) => void
}

const localFind = searchKeymap.filter(binding => binding.run !== gotoLine).map(binding =>
  binding.key === 'Escape' ? { ...binding, stopPropagation: true } : binding)

export function IsolatedBlock({ path, text, block, onJump }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const jump = useRef(onJump)
  useLayoutEffect(() => { jump.current = onJump }, [onJump])
  const slice = useMemo(() => isolatedSource(path, text, block), [path, text, block])

  useLayoutEffect(() => {
    if (!slice) return
    const absolute = (n: number) => slice.line + n - 1
    const view = new EditorView({
      parent: host.current!,
      doc: slice.source,
      dispatchTransactions: dispatchSafely,
      extensions: [
        sourceAccess(true), lineEndings(slice.source), readingLanguage(path), syntaxColors,
        lineNumbers({ formatNumber: n => String(absolute(n)) }), highlightActiveLine(),
        search({ top: true }),
        keymap.of([{
          key: 'Enter',
          run({ state }) {
            jump.current(absolute(state.doc.lineAt(state.selection.main.head).number))
            return true
          },
        }, ...localFind, ...standardKeymap]),
        EditorView.contentAttributes.of({
          'aria-label': 'Isolated source', 'aria-keyshortcuts': 'Enter', spellcheck: 'false',
        }),
      ],
    })
    view.focus()
    return () => view.destroy()
  }, [path, slice])

  return slice
    ? <div className="glimpse-buffer glimpse-reference glimpse-isolated" ref={host} />
    : <p role="status">This block is unavailable for isolation.</p>
}

import { isolateHistory } from '@codemirror/commands'
import { foldedRanges } from '@codemirror/language'
import type { EditorView } from '@codemirror/view'
import { revisionEndings, serialize } from './endings'
import { readingLevel } from './reading'

export type RestoreRequest = { requestId: number; text: string; expected: string }

export function restoreRevision(view: EditorView, { expected, text }: RestoreRequest) {
  const { state } = view
  if (state.readOnly) return 'Source is read-only. Turn off read-only mode before restoring a revision.'
  if (view.composing) return 'Finish typing before restoring a revision.'
  if (serialize(state) !== expected) return 'The buffer changed. Review the current text before restoring.'
  const reveal = foldedRanges(state).size ? readingLevel(state, 4) : null
  if (text === expected) {
    if (reveal) view.dispatch(reveal)
    return
  }
  const restore = (reveal?.state ?? state).update({
    changes: { from: 0, to: state.doc.length, insert: text },
    effects: revisionEndings(text),
    annotations: isolateHistory.of('full'),
    selection: { anchor: 0 },
    scrollIntoView: true,
  })
  view.dispatch(reveal ? [reveal, restore] : [restore])
}

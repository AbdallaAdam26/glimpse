import type { EditorState } from '@codemirror/state'
import { gutter, GutterMarker } from '@codemirror/view'

class LineLabel extends GutterMarker {
  constructor(readonly number: number, readonly current = false) {
    super()
    this.elementClass = current ? 'glimpse-current-number' : ''
  }

  readonly elementClass: string

  eq(other: LineLabel) {
    return this.number === other.number && this.current === other.current
  }

  toDOM() {
    return document.createTextNode(String(this.number))
  }
}

function currentLine(state: EditorState) {
  return state.doc.lineAt(state.selection.main.head).number
}

export const relativeNumbers = gutter({
  class: 'cm-lineNumbers',
  initialSpacer: view => new LineLabel(view.state.doc.lines),
  updateSpacer: (marker, update) => update.startState.doc.lines === update.state.doc.lines
    ? marker : new LineLabel(update.state.doc.lines),
  lineMarkerChange: update => update.docChanged ||
    (update.selectionSet && currentLine(update.startState) !== currentLine(update.state)),
  lineMarker({ state }, line) {
    const number = state.doc.lineAt(line.from).number
    const distance = Math.abs(number - currentLine(state))
    return new LineLabel(distance || number, distance === 0)
  },
})

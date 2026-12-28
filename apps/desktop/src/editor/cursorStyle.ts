import { drawSelection, EditorView } from '@codemirror/view'

export const drawnSelection = drawSelection({ cursorBlinkRate: 0 })

export const cursorStyles = {
  wide: [drawnSelection, EditorView.editorAttributes.of({ 'data-cursor-style': 'wide' })],
  underline: [drawnSelection, EditorView.editorAttributes.of({ 'data-cursor-style': 'underline' })],
}

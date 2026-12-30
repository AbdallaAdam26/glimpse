import { EditorView, type EditorViewConfig } from '@codemirror/view'

export function mountEditor(config: EditorViewConfig) {
  const view = new EditorView(config)
  view.lineBlockAtHeight(view.scrollDOM.scrollTop)
  return view
}

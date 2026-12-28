import { StateEffect, StateField } from '@codemirror/state'
import { EditorView, showPanel } from '@codemirror/view'

type Notice = { kind: 'syntax' | 'copy', message: string }
const report = StateEffect.define<Notice>()

export const commandFeedback = StateField.define<Notice | null>({
  create: () => null,
  update(previous, tr) {
    if (tr.docChanged) return null
    for (const effect of tr.effects) if (effect.is(report)) return effect.value
    return tr.selection ? null : previous
  },
  provide: field => showPanel.from(field, notice => notice ? () => {
    const dom = document.createElement('div')
    dom.className = 'glimpse-' + notice.kind + '-status'
    dom.setAttribute('role', 'status')
    dom.textContent = notice.message
    return { dom }
  } : null),
})

export function feedback(message: string, kind: Notice['kind'] = 'syntax') {
  return [report.of({ kind, message }), EditorView.announce.of(message)]
}

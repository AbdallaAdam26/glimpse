import { codeFolding, syntaxTree, unfoldEffect } from '@codemirror/language'
import { countColumn } from '@codemirror/state'
import { pythonTree } from './pythonStructure'
import { pythonSentence } from './pythonReading'
import { EditorView } from '@codemirror/view'

function firstSentence(comment: string) {
  const text = comment.startsWith('///') ? comment.slice(3).replace(/\n\s*\/\/\//g, '\n') : comment.slice(3, -2)
  const prose = text.split('\n')
    .map(line => line.replace(/^\s*\*?\s?/, '').trim())
    .join(' ').trim().replace(/^@(?:description|summary)\s+/, '').split(/(?:^|\s)@\w/)[0].trim()
  return prose.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? prose
}

function label(button: HTMLButtonElement, start: number) {
  const count = Number(button.dataset.lines)
  const first = start + Number(button.dataset.after)
  const last = start + count - Number(button.dataset.before)
  const range = last > first ? `lines ${first}–${last}` : `line ${first}`
  button.textContent = '··· ' + range
  button.setAttribute('aria-label', 'Reveal folded code, ' + range)
}

export const placeholders = codeFolding({
  preparePlaceholder(state, { from, to }) {
    const first = state.doc.lineAt(from)
    const last = state.doc.lineAt(to)
    const marker = state.sliceDoc(from, from + 3)
    const python = pythonTree(syntaxTree(state))
    const doc = marker === '///' || (marker === '/**' && state.sliceDoc(to - 2, to) === '*/')
    const sentence = python
      ? (to - from <= 2048 ? pythonSentence(state.sliceDoc(from, to)) : '')
      : doc ? firstSentence(state.sliceDoc(from, to)) : ''
    return {
      size: to - from,
      sentence,
      indent: sentence ? countColumn(state.sliceDoc(first.from, from), state.tabSize) : 0,
      start: first.number, lines: last.number - first.number,
      after: from === first.to || state.sliceDoc(from, first.to).trim() === '',
      before: to !== last.to && !state.sliceDoc(last.from, to).trim(),
    }
  },
  placeholderDOM(view, _reveal, data) {
    const button = document.createElement('button')
    button.type = 'button'
    if (data.sentence) {
      button.className = 'glimpse-doc'
      button.style.setProperty('--doc-indent', data.indent + 'ch')
      const sentence = document.createElement('span')
      sentence.textContent = data.sentence
      button.append(sentence)
      button.title = 'Show documentation'
    } else {
      button.className = 'glimpse-fold'
      button.dataset.lines = String(data.lines)
      button.dataset.after = String(Number(data.after))
      button.dataset.before = String(Number(data.before))
      label(button, data.start)
    }
    button.onclick = event => {
      event.preventDefault()
      const from = view.posAtDOM(button)
      view.dispatch({ effects: unfoldEffect.of({ from, to: from + data.size }) })
      view.focus()
    }
    return button
  },
})

export const refreshLabels = EditorView.updateListener.of(update => {
  if (!update.docChanged && !update.viewportChanged) return
  const { view, state } = update
  for (const button of view.contentDOM.querySelectorAll<HTMLButtonElement>('.glimpse-fold')) {
    label(button, state.doc.lineAt(view.posAtDOM(button)).number)
  }
})

import { highlightingFor, syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { highlightTree } from '@lezer/highlight'

const most = 3
const reach = 3000

/** The lines that open what a line sits inside, found by how far in they start. That holds for any language. */
export function openers(text: (line: number) => string, line: number, tab = 4): number[] {
  const indent = (row: string) => {
    let width = 0
    for (const sign of row) {
      if (sign === ' ') width++
      else if (sign === '\t') width += tab - width % tab
      else return width
    }
    return -1
  }
  let at = line
  while (at > 1 && indent(text(at)) < 0) at--
  let limit = indent(text(at))
  const found: number[] = []
  for (let row = at - 1; row > 0 && limit > 0 && at - row < reach; row--) {
    const code = text(row)
    const width = indent(code)
    if (width < 0 || width >= limit) continue
    limit = width
    // A lone bracket or a comment says nothing about what is open.
    if (/^\s*(?:[)}\]>]|\/\/|\/?\*|#(?!\w)|--)/.test(code)) {
      if (/^\s*[)}\]]/.test(code)) limit = width + 1
      continue
    }
    found.unshift(row)
  }
  return found
}

function colored(state: EditorState, number: number) {
  const line = state.doc.line(number)
  const dom = document.createElement('span')
  let done = line.from
  const plain = (to: number) => { if (to > done) dom.append(state.sliceDoc(done, to)); done = Math.max(done, to) }
  highlightTree(syntaxTree(state), { style: tags => highlightingFor(state, tags) }, (from, to, className) => {
    const start = Math.max(from, line.from)
    const end = Math.min(to, line.to)
    if (start >= end) return
    plain(start)
    dom.append(Object.assign(document.createElement('span'), { className, textContent: state.sliceDoc(start, end) }))
    done = end
  }, line.from, line.to)
  plain(line.to)
  return dom
}

/** Keeps the headings of the function or type being read in sight once they scroll away. */
export const sticky = ViewPlugin.fromClass(class {
  dom = document.createElement('div')
  shown = ''
  queued = false
  constructor(readonly view: EditorView) {
    this.dom.className = 'cm-sticky'
    this.dom.setAttribute('aria-hidden', 'true')
    view.dom.append(this.dom)
    view.scrollDOM.addEventListener('scroll', this.later, { passive: true })
    this.later()
  }
  update(update: ViewUpdate) {
    if (update.docChanged) this.shown = ''
    if (update.docChanged || update.geometryChanged || update.viewportChanged) this.later()
  }
  later = () => {
    if (this.queued) return
    this.queued = true
    this.view.requestMeasure({ key: this, read: view => this.find(view), write: lines => { this.queued = false; this.draw(lines) } })
  }
  find(view: EditorView): number[] {
    const { doc } = view.state
    const top = view.scrollDOM.scrollTop - view.documentPadding.top
    if (top <= 0) return []
    const text = (line: number) => doc.line(line).text
    let lines: number[] = []
    // Each heading covers a row, so the first row in sight moves down with them.
    for (let count = 0; count <= most; count++) {
      const first = doc.lineAt(view.lineBlockAtHeight(top + count * view.defaultLineHeight).from).number
      lines = openers(text, first).filter(line => view.lineBlockAt(doc.line(line).from).top < top + count * view.defaultLineHeight)
      if (lines.length <= count) break
    }
    return lines.slice(0, most)
  }
  draw(lines: number[]) {
    const next = lines.join()
    if (next === this.shown) return
    this.shown = next
    this.dom.replaceChildren(...lines.map(number => {
      const row = document.createElement('div')
      const label = Object.assign(document.createElement('i'), { textContent: String(number) })
      label.style.width = (this.view.contentDOM.offsetLeft || 46) + 'px'
      row.append(label, colored(this.view.state, number))
      row.addEventListener('mousedown', event => {
        event.preventDefault()
        const { from } = this.view.state.doc.line(number)
        this.view.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: 'start', yMargin: this.view.defaultLineHeight * (lines.indexOf(number) + 1) }) })
        this.view.focus()
      })
      return row
    }))
  }
  destroy() {
    this.view.scrollDOM.removeEventListener('scroll', this.later)
    this.dom.remove()
  }
})

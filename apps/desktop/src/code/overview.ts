import { syntaxTree } from '@codemirror/language'
import { diagnosticCount, forEachDiagnostic } from '@codemirror/lint'
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { highlightTree, tagHighlighter, tags as t } from '@lezer/highlight'
import { changedLines } from './changes'

const width = 64
const row = 2
const step = .62
const kinds = tagHighlighter([
  { tag: [t.keyword, t.modifier, t.operatorKeyword], class: 'keyword' }, { tag: [t.function(t.variableName), t.function(t.propertyName)], class: 'function' },
  { tag: [t.typeName, t.className, t.tagName, t.namespace], class: 'type' }, { tag: [t.string, t.regexp], class: 'string' },
  { tag: [t.number, t.bool, t.null], class: 'number' }, { tag: [t.comment, t.meta], class: 'comment' },
])

/** A small picture of the whole file. Drag it to move through the code. */
export const overview = ViewPlugin.fromClass(class {
  dom = document.createElement('div')
  canvas = document.createElement('canvas')
  box = document.createElement('div')
  frame = 0
  stale = true
  tree: unknown
  constructor(readonly view: EditorView) {
    this.dom.className = 'cm-overview'
    this.dom.setAttribute('aria-hidden', 'true')
    this.box.className = 'cm-overview-box'
    this.dom.append(this.canvas, this.box)
    view.dom.append(this.dom)
    view.scrollDOM.addEventListener('scroll', this.place, { passive: true })
    this.dom.addEventListener('pointerdown', this.down)
    this.dom.addEventListener('wheel', this.wheel, { passive: true })
    this.later(true)
  }
  update(update: ViewUpdate) {
    const tree = syntaxTree(update.state)
    const marked = update.transactions.some(tr => tr.effects.length) || diagnosticCount(update.state) !== diagnosticCount(update.startState)
    if (update.docChanged || tree !== this.tree || marked) this.later(true)
    else if (update.geometryChanged) this.later(false)
    this.tree = tree
  }
  later(redraw: boolean) {
    this.stale ||= redraw
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.place() })
  }
  /** How far the picture itself has moved, for files taller than it. */
  measure() {
    const { scrollDOM: { scrollTop, scrollHeight, clientHeight }, state: { doc } } = this.view
    const tall = doc.lines * row
    const spare = Math.max(0, tall - clientHeight)
    const through = scrollHeight > clientHeight ? scrollTop / (scrollHeight - clientHeight) : 0
    return { scrollTop, scrollHeight, clientHeight, offset: spare * through }
  }
  last = -1
  place = () => {
    if (!this.view.dom.isConnected) return
    const { offset, clientHeight } = this.measure()
    const { view } = this
    const line = (height: number) => view.state.doc.lineAt(view.lineBlockAtHeight(height).from).number - 1
    const top = view.scrollDOM.scrollTop - view.documentPadding.top
    const from = line(Math.max(0, top)) * row - offset
    const to = (line(top + clientHeight) + 1) * row - offset
    this.box.style.transform = 'translateY(' + from + 'px)'
    this.box.style.height = Math.max(12, to - from) + 'px'
    if (this.stale || offset !== this.last) this.draw(offset, clientHeight)
  }
  draw(offset: number, height: number) {
    this.stale = false
    this.last = offset
    const scale = devicePixelRatio || 1
    const { canvas, view: { state } } = this
    if (canvas.width !== width * scale || canvas.height !== height * scale) {
      canvas.width = width * scale
      canvas.height = height * scale
      canvas.style.height = height + 'px'
    }
    const pen = canvas.getContext('2d')
    if (!pen || !height) return
    pen.setTransform(scale, 0, 0, scale, 0, 0)
    pen.clearRect(0, 0, width, height)
    const style = getComputedStyle(this.view.dom)
    const color = (name: string) => style.getPropertyValue(name).trim()
    const { doc } = state
    const first = Math.max(1, Math.floor(offset / row) + 1)
    const final = Math.min(doc.lines, Math.ceil((offset + height) / row))
    if (first > final) return
    const start = doc.line(first).from
    const end = doc.line(final).to
    const runs: Array<{ from: number; to: number; kind: string }> = []
    highlightTree(syntaxTree(state), kinds, (from, to, kind) => runs.push({ from, to, kind }), start, end)
    const paint = (number: number, from: number, text: string) => {
      const y = (number - 1) * row - offset
      for (const { 0: word, index } of text.matchAll(/\S+/g)) {
        const x = 6 + (from + index) * step
        if (x < width) pen.fillRect(x, y, Math.min(word.length * step, width - x), row - .7)
      }
    }
    pen.globalAlpha = .34
    pen.fillStyle = color('--ink-code')
    for (let number = first; number <= final; number++) paint(number, 0, doc.line(number).text.slice(0, 110))
    pen.globalAlpha = .62
    for (const { from, to, kind } of runs) {
      pen.fillStyle = color('--code-' + kind)
      for (let at = Math.max(from, start); at < Math.min(to, end);) {
        const line = doc.lineAt(at)
        paint(line.number, at - line.from, state.sliceDoc(at, Math.min(to, line.to)))
        at = line.to + 1
      }
    }
    pen.globalAlpha = 1
    const tones = { added: '--thing-4', changed: '--thing-2', removed: '--broken' }
    for (const { line, to, kind } of changedLines(state)) {
      pen.fillStyle = color(tones[kind])
      pen.fillRect(0, (line - 1) * row - offset, 2, Math.max(row, (to - line + 1) * row))
    }
    forEachDiagnostic(state, ({ severity }, from) => {
      if (severity !== 'error' && severity !== 'warning') return
      pen.fillStyle = color(severity === 'error' ? '--broken' : '--thing-1')
      pen.fillRect(width - 5, (doc.lineAt(from).number - 1) * row - offset - .5, 5, 3)
    })
  }
  wheel = (event: WheelEvent) => { this.view.scrollDOM.scrollTop += event.deltaY }
  down = (event: PointerEvent) => {
    if (event.button) return
    event.preventDefault()
    const { view, dom } = this
    const go = ({ clientY }: PointerEvent) => {
      const { offset, clientHeight } = this.measure()
      const line = Math.round((clientY - dom.getBoundingClientRect().top + offset) / row)
      const { from } = view.state.doc.line(Math.max(1, Math.min(view.state.doc.lines, line)))
      view.scrollDOM.scrollTop = view.lineBlockAt(from).top - clientHeight / 2
    }
    const stop = () => { dom.removeEventListener('pointermove', go); dom.removeEventListener('pointerup', stop); dom.removeEventListener('pointercancel', stop) }
    dom.setPointerCapture(event.pointerId)
    dom.addEventListener('pointermove', go)
    dom.addEventListener('pointerup', stop)
    dom.addEventListener('pointercancel', stop)
    go(event)
  }
  destroy() {
    cancelAnimationFrame(this.frame)
    this.view.scrollDOM.removeEventListener('scroll', this.place)
    this.dom.remove()
  }
})

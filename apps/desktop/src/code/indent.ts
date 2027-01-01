import { indentUnit } from '@codemirror/language'
import type { EditorState, Extension } from '@codemirror/state'
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view'

/** The indentation a file already uses, so Tab adds the same thing. */
export function detectIndent(text: string) {
  const steps = new Map<number, number>()
  let previous = 0
  let tabs = 0
  let spaces = 0
  for (const line of text.split('\n', 1000)) {
    if (!line.trim()) continue
    if (line.startsWith('\t')) { tabs++; continue }
    const width = line.search(/\S/)
    // A leading " *" is the body of a comment, not a level.
    if (line.startsWith(' *', width - 1)) continue
    if (width) spaces++
    const step = width - previous
    if (step === 2 || step === 4 || step === 8) steps.set(step, (steps.get(step) ?? 0) + 1)
    previous = width
  }
  if (tabs > spaces) return '\t'
  const [best] = [...steps].sort((a, b) => b[1] - a[1])
  return ' '.repeat(best?.[0] ?? 2)
}

function columns(line: string, tab: number) {
  let width = 0
  for (const char of line) {
    if (char === ' ') width++
    else if (char === '\t') width += tab - width % tab
    else return width
  }
  return -1
}

const near = 200

/** An empty line continues the guides of the shallower line around it. */
function depthAt(state: EditorState, number: number) {
  const own = columns(state.doc.line(number).text, state.tabSize)
  if (own >= 0) return own
  function look(by: 1 | -1) {
    for (let at = number + by, left = near; at > 0 && at <= state.doc.lines && left; at += by, left--) {
      const width = columns(state.doc.line(at).text, state.tabSize)
      if (width >= 0) return width
    }
    return 0
  }
  return Math.min(look(-1), look(1))
}

function guides(view: EditorView) {
  const { state } = view
  const unit = state.facet(indentUnit)
  const size = unit === '\t' ? state.tabSize : unit.length
  const ranges = []
  for (const { from, to } of view.visibleRanges) {
    for (let at = from; at <= to;) {
      const line = state.doc.lineAt(at)
      const depth = depthAt(state, line.number)
      const levels = Math.min(20, Math.ceil(depth / size))
      // Tabs measure from the start of the row, so moving the row would change their width.
      const hang = view.lineWrapping && !line.text.startsWith('\t')
      if (levels > 0 || hang) {
        ranges.push(Decoration.line({
          class: (levels > 0 ? 'cm-guides' : '') + (hang ? ' cm-hang' : ''),
          attributes: { style: `--guides: ${levels * size}ch; --guide: ${size}ch; --hang: ${Math.min(40, depth) + 4}ch` },
        }).range(line.from))
      }
      at = line.to + 1
    }
  }
  return Decoration.set(ranges, true)
}

const guideLines = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  wrapped: boolean
  constructor(view: EditorView) {
    this.wrapped = view.lineWrapping
    this.decorations = guides(view)
  }
  update(update: ViewUpdate) {
    const wrapped = update.view.lineWrapping
    if (update.docChanged || update.viewportChanged || wrapped !== this.wrapped) this.decorations = guides(update.view)
    this.wrapped = wrapped
  }
}, { decorations: plugin => plugin.decorations })

export function indentation(text: string): Extension {
  return [indentUnit.of(detectIndent(text)), guideLines]
}

import { getChunks, getOriginalDoc, unifiedMergeView } from '@codemirror/merge'
import { EditorState } from '@codemirror/state'
import { EditorView, lineNumbers } from '@codemirror/view'
import { readingLanguage, supportsReading } from './languages'
import { syntaxColors } from './syntaxColors'

type Comparison = { original: string; current: string; marked: boolean }

function prepareText(disk: string, buffer: string, checkpoint: boolean): Comparison | string {
  const versions = checkpoint ? 'The checkpoint and editor buffer can each' : 'Each version can'
  const limitMessage = `Too large for inline comparison. ${versions} contain up to 300,000 UTF-16 units, 10,000 lines and 10,000 units per line.`
  if (disk.length > 300_000 || buffer.length > 300_000) return limitMessage
  if (disk === buffer) return checkpoint ? 'The current buffer matches the checkpoint.' : 'The current buffer matches the file on disk.'
  const endings = new Set<string>()
  for (const text of [disk, buffer]) {
    let start = 0
    let lines = 1
    for (const match of text.matchAll(/\r\n?|\n/g)) {
      if (++lines > 10_000 || match.index - start > 10_000) return limitMessage
      endings.add(match[0])
      start = match.index + match[0].length
    }
    if (text.length - start > 10_000) return limitMessage
  }
  const marked = endings.size > 1 || /[\r\n]$/.test(disk) !== /[\r\n]$/.test(buffer)
  const display = (text: string) => marked
    ? text.replace(/\r\n?|\n/g, end => end === '\n' ? '⟨LF⟩\n' : end === '\r' ? '⟨CR⟩\n' : '⟨CRLF⟩\n')
    : text.replace(/\r\n?/g, '\n')
  return { original: display(disk), current: display(buffer), marked }
}

export function enableExpansion(view: EditorView) {
  for (const row of view.dom.querySelectorAll<HTMLElement>('.cm-collapsedLines:not([tabindex])')) {
    row.tabIndex = 0
  }
}

export function prepareComparison(path: string, disk: string, buffer: string, baseline: 'disk' | 'checkpoint' = 'disk') {
  const checkpoint = baseline === 'checkpoint'
  const location = checkpoint ? 'in the checkpoint' : 'on disk'
  const data = prepareText(disk, buffer, checkpoint)
  if (typeof data === 'string') return data
  const syntax = !data.marked && supportsReading(path) && data.current.length < 80_000
  const state = EditorState.create({
    doc: data.current,
    extensions: [
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      EditorState.changeFilter.of(() => false),
      EditorView.contentAttributes.of({
        tabindex: '0', 'aria-readonly': 'true',
        'aria-label': `Read-only comparison. Minus lines are ${location}. Plus lines are in the editor.`,
      }),
      EditorView.lineWrapping, lineNumbers(),
      syntax ? [readingLanguage(path), syntaxColors] : [],
      unifiedMergeView({
        original: data.original, mergeControls: false, gutter: false,
        collapseUnchanged: { margin: 3, minSize: 5 },
        diffConfig: { scanLimit: 500, timeout: 60 },
      }),
      EditorView.updateListener.of(update => {
        if (update.viewportChanged || update.geometryChanged) enableExpansion(update.view)
      }),
    ],
  })
  const chunks = getChunks(state)!.chunks
  const original = getOriginalDoc(state)
  if (chunks.some(chunk => chunk.toA > chunk.fromA &&
    original.lineAt(chunk.endA).number - original.lineAt(chunk.fromA).number >= 2000)) {
    return `Too large for inline comparison. A single change spans more than 2,000 lines ${location}.`
  }
  const coarse = chunks.some(chunk => !chunk.precise)
  const summary = `${chunks.length} changed ${chunks.length === 1 ? 'region' : 'regions'}${coarse ? ' · Approximate diff' : ''}`
  return { state, summary, marked: data.marked }
}

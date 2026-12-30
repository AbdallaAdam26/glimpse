import { getChunks, getOriginalDoc, unifiedMergeView } from '@codemirror/merge'
import { EditorState } from '@codemirror/state'
import { EditorView, lineNumbers } from '@codemirror/view'
import { readingLanguage, supportsReading } from './languages'
import { plainTextMetrics, syntaxColors } from './syntaxColors'
import { changeNavigation } from './changeNavigation'

type Comparison = { original: string; current: string; marked: boolean }

function localLabels(legend: string) {
  const name = legend.toLowerCase()
  return {
    legend, name, region: `Read-only ${name} differences`, location: `in the ${name}`,
    versions: `The ${name} and editor buffer can each`,
  }
}

export const comparisonLabels = {
  disk: {
    legend: 'On disk', name: 'file on disk', region: 'Read-only differences',
    location: 'on disk', versions: 'Each version can',
  },
  snapshot: localLabels('Disk snapshot'),
  checkpoint: localLabels('Checkpoint'),
  recovery: localLabels('Recovery draft'),
  revision: localLabels('Local revision'),
}

export type Baseline = keyof typeof comparisonLabels

function prepareText(disk: string, buffer: string, baseline: Baseline): Comparison | string {
  const { name, versions } = comparisonLabels[baseline]
  const limitMessage = `Too large for inline comparison. ${versions} contain up to 300,000 UTF-16 units, 10,000 lines and 10,000 units per line.`
  if (disk.length > 300_000 || buffer.length > 300_000) return limitMessage
  if (disk === buffer) return `The current buffer matches the ${name}.`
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
    row.addEventListener('click', () => view.contentDOM.focus({ preventScroll: true }))
  }
}

export function prepareComparison(path: string, disk: string, buffer: string, baseline: Baseline, description: string) {
  const { location } = comparisonLabels[baseline]
  const data = prepareText(disk, buffer, baseline)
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
        'aria-labelledby': description,
      }),
      EditorView.lineWrapping, lineNumbers(), changeNavigation,
      syntax ? [readingLanguage(path), syntaxColors] : plainTextMetrics,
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
  return { state, chunks, coarse, marked: data.marked }
}

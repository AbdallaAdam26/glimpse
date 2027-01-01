import { resolve } from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const editor = resolve(import.meta.dirname, '../../src/editor')

const sample = [
  'export function read(id: string) {', '  const a = "🌿"', '  const b = 2',
  '  const hidden = "e\u0301"', '  const d = 4', '  return hidden', '}', '',
].join('\r\n')

/** Runs the local code analysis in a real editor and records everything it publishes. */
const harness = `
  import { history, redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
  import { ensureSyntaxTree, foldedRanges, syntaxTree } from '@codemirror/language'
  import { EditorSelection, EditorState } from '@codemirror/state'
  import { EditorView } from '@codemirror/view'
  import { blockContext } from './blockContext'
  import { contextUpdates, matchesSnapshot } from './contextUpdates'
  import { lineEndings, serialize } from './endings'
  import { findExport, findExportTarget } from './exports'
  import { readingLanguage, supportsAnalysis, supportsContext, supportsReading } from './languages'
  import { outline } from './outline'
  import { pythonReader } from './pythonStructure'
  import { rustReader } from './rustLanguage'
  import { sliceSource } from './sourceRanges'
  import { explainLocally } from '../explain/local'
  import { subjectFor } from '../explain/subject'
  import { hasCallerSite, importedCalls, namedExport } from './workspaceCallers'

  Object.assign(window, {
    findExport, findExportTarget, hasCallerSite, importedCalls, namedExport, sliceSource,
    supportsAnalysis, supportsContext, supportsReading, pythonParser: pythonReader.parser, rustParser: rustReader.parser,
  })
  window.parsed = () => syntaxTree(view.state).length === view.state.doc.length
  window.foldCount = () => foldedRanges(view.state).size
  window.select = pairs => view.dispatch({ selection: EditorSelection.create(
    pairs.map(([anchor, head]) => EditorSelection.range(anchor, head))) })
  for (const [name, run] of [['Undo', undo], ['Redo', redo]]) {
    const button = document.body.appendChild(document.createElement('button'))
    button.textContent = name
    button.onclick = () => run(view)
  }

  window.sourceState = () => [serialize(view.state), undoDepth(view.state), redoDepth(view.state)]

  window.explain = (path, selection = null) => {
    const text = view.state.doc.toString()
    const at = pos => view.state.doc.lineAt(pos).number
    const focus = { line: at(view.state.selection.main.head), selection: selection && { ...selection, text: text.split('\\n').slice(selection.from - 1, selection.to).join('\\n') } }
    const subject = subjectFor(path, text, focus, contexts.at(-1) ?? null, outlines.at(-1) ?? [])
    return { ...explainLocally(subject, outlines.at(-1) ?? [], path), kind: subject.kind, title: subject.title }
  }

  let stop
  window.mount = ([text, path = 'sample.ts']) => {
    stop?.()
    window.contexts = []
    window.changes = []
    window.outlines = []
    const context = contextUpdates(path, value => contexts.push(value))
    const list = state => outlines.push(outline(state.doc, ensureSyntaxTree(state, state.doc.length, 1000)))
    window.view = new EditorView({
      parent: document.body,
      state: EditorState.create({ doc: text, extensions: [
        lineEndings(text), history(), supportsContext(path) ? readingLanguage(path) : [],
        EditorState.allowMultipleSelections.of(true),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            context.changed()
            changes.push(serialize(update.state))
            if (supportsContext(path)) list(update.state)
          }
          if (update.docChanged || update.selectionSet) context.refresh(update.state)
        }),
      ] }),
    })
    if (supportsContext(path)) list(view.state)
    context.refresh(view.state)
    stop = () => { context.cancel(); view.destroy() }
  }
  window.jump = target => {
    if (!target) return
    const line = view.state.doc.line(target.line)
    view.dispatch({ selection: { anchor: target.offset ?? line.from + line.text.search(/\\S|$/) } })
  }
`

/** Opens the harness in its own browser, so each language's checks can run side by side. */
export async function openAnalysis(t) {
  const { outputFiles } = await build({
    bundle: true, write: false, outdir: 'memory', stdin: { resolveDir: editor, loader: 'tsx', contents: harness },
  })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(2000)
  await page.addScriptTag({ content: outputFiles.find(file => file.path.endsWith('.js')).text })
  return {
    page, sample,
    mount: (...args) => page.evaluate(args => window.mount(args), args),
    click: name => page.getByRole('button', { name, exact: true }).click(),
    latest: () => page.evaluate(() => changes.at(-1)),
    key: combo => page.keyboard.press(combo),
    selection: () => page.evaluate(() => view.state.selection.toJSON()),
  }
}

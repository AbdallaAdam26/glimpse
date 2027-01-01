import {
  acceptCompletion, autocompletion, insertCompletionText, pickedCompletion, snippet, type Completion, type CompletionContext, type CompletionResult,
} from '@codemirror/autocomplete'
import { ensureSyntaxTree } from '@codemirror/language'
import { Prec, type EditorState } from '@codemirror/state'
import { keymap, type EditorView } from '@codemirror/view'
import { serialize } from '../editor/endings'
import { supportsContext } from '../editor/languages'
import { suggestionsAt, type Suggestion } from '../editor/suggestions'
import { kindName, readSnippet, type CompletionItem, type CompletionList, type Range, type TextEdit } from '../tools/protocol'
import { fromPosition, showCode, showMarkup, toChanges, toPosition, type Assist } from './positions'
import { wordsIn } from './words'

const part = /[\p{L}\p{N}_$]*$/u
const whole = /^[\p{L}\p{N}_$]*$/u
const optionLimit = 400

function info(state: EditorState, item: CompletionItem) {
  const nodes = [...item.detail && !item.detail.startsWith('Auto import') ? [showCode(state, item.detail)] : [], ...showMarkup(state, item.documentation)]
  if (!nodes.length) return null
  const dom = document.createElement('div')
  dom.className = 'hint'
  dom.append(...nodes)
  return dom
}

/** Turns one answer into something the list can show and insert. */
function toOption(item: CompletionItem, list: CompletionList, assist: Assist): Completion {
  const { client } = assist
  const edit = item.textEdit
  const text = edit?.newText ?? item.textEditText ?? item.insertText ?? item.label
  const asSnippet = (item.insertTextFormat ?? list.itemDefaults?.insertTextFormat) === 2
  if (item.data === undefined && list.itemDefaults?.data !== undefined) item.data = list.itemDefaults.data
  let full: Promise<CompletionItem> | undefined
  const complete = () => full ??= client.capabilities.completionProvider?.resolveProvider
    ? client.request<CompletionItem>('completionItem/resolve', item, 5000).then(found => ({ ...item, ...found }), () => item) : Promise.resolve(item)
  let known: CompletionItem | undefined

  function apply(view: EditorView, option: Completion, from: number, to: number) {
    const before = view.state.doc
    const extra = (known ?? item).additionalTextEdits
    // An import goes in together with the name, so one undo takes both away.
    if (asSnippet) {
      const template = readSnippet(text)
      if (/\$\{\d*[:}]/.test(template)) {
        snippet(template)(view, option, from, to)
        if (extra?.length) addAbove(view, extra)
      } else finish(template)
    } else finish(text)

    function finish(inserted: string) {
      const main = insertCompletionText(view.state, inserted, from, to)
      if (!extra?.length) return view.dispatch({ ...main, annotations: pickedCompletion.of(option) })
      const named = view.state.update(main)
      const above = view.state.changes(toChanges(before, extra)).map(named.changes)
      view.dispatch({
        changes: named.changes.compose(above), selection: named.newSelection.map(above),
        annotations: pickedCompletion.of(option), userEvent: 'input.complete', scrollIntoView: true,
      })
    }
    if (extra || known) return
    const line = view.state.doc.lineAt(Math.min(from, view.state.doc.length)).from
    void complete().then(({ additionalTextEdits }) => {
      // Typing may have gone on, but nothing above this line has moved.
      if (additionalTextEdits && view.dom.isConnected) addAbove(view, additionalTextEdits.filter(({ range }) => fromPosition(before, range.end) <= line))
    })
  }

  const about = item.labelDetails?.description ?? (item.detail?.startsWith('Auto import') ? /from ['"]([^'"]+)/.exec(item.detail)?.[1] : undefined)
  const word = item.filterText && whole.test(item.filterText) ? item.filterText : item.label.replace(/[^\p{L}\p{N}_$].*$/u, '') || item.label
  return {
    label: word, displayLabel: item.label + (item.labelDetails?.detail ?? ''), sortText: item.sortText ?? item.label,
    detail: about ? 'from ' + about : kindName(item.kind), apply,
    async info() {
      known = await complete()
      return shown ? info(shown, known) : null
    },
  }
}

function addAbove(view: EditorView, edits: TextEdit[]) {
  if (edits.length) view.dispatch({ changes: toChanges(view.state.doc, edits), userEvent: 'input.complete' })
}

/** The state the list was last opened for, which decides the colors of its code. */
let shown: EditorState | undefined

async function fromTool(context: CompletionContext, assist: Assist): Promise<CompletionResult | null> {
  const { state, pos, explicit } = context
  const { client, uri } = assist
  const word = part.exec(state.sliceDoc(state.doc.lineAt(pos).from, pos))![0]
  const sign = state.sliceDoc(pos - 1, pos)
  const triggered = !word && client.capabilities.completionProvider?.triggerCharacters?.includes(sign)
  if (!explicit && !word && (!triggered || /\s/.test(sign)) || /^\d/.test(word)) return null
  client.sync(uri, assist.identifier, serialize(state))
  const stop = new AbortController()
  context.addEventListener('abort', () => stop.abort(), { onDocChange: true })
  const answer = await client.request<CompletionList | CompletionItem[] | null>('textDocument/completion', {
    textDocument: { uri }, position: toPosition(state.doc, pos),
    context: triggered ? { triggerKind: 2, triggerCharacter: sign } : { triggerKind: 1 },
  }, 8000, stop.signal)
  const list: CompletionList = Array.isArray(answer) ? { items: answer } : answer ?? { items: [] }
  if (!list.items.length) return null
  shown = state
  const shared = list.itemDefaults?.editRange
  const rangeOf = (range: Range | { insert: Range } | undefined) => range && ('insert' in range ? range.insert : range)
  const range = rangeOf(shared) ?? list.items[0].textEdit?.range ?? list.items[0].textEdit?.insert
  const start = range ? fromPosition(state.doc, range.start) : pos - word.length
  // Options are matched by word, so what comes before it stays as it is.
  const from = start <= pos && whole.test(state.sliceDoc(start, pos)) ? start : pos - word.length
  const low = word.toLowerCase()
  const items = list.items.filter(({ label, filterText }) => !low || (filterText ?? label).toLowerCase().includes(low[0]))
    .sort((a, b) => Number(!(a.filterText ?? a.label).toLowerCase().startsWith(low)) - Number(!(b.filterText ?? b.label).toLowerCase().startsWith(low))
      || ((a.sortText ?? a.label) < (b.sortText ?? b.label) ? -1 : 1)).slice(0, optionLimit)
  const options = items.map(item => toOption(item, list, assist))
  return { from, options, validFor: list.isIncomplete || list.items.length > optionLimit ? undefined : whole }
}

/** Ways to finish a word, without any AI: the language tool if there is one, then what the file itself shows. */
export function completion(path: string, analyzed: boolean, assist: () => Assist | undefined, namesIn: (specifier: string) => Promise<Suggestion[]>, others: () => string[]) {
  async function own(context: CompletionContext): Promise<CompletionResult | null> {
    const { state, pos, explicit } = context
    const tree = ensureSyntaxTree(state, state.doc.length, 50)
    const found = tree && suggestionsAt(state.doc, tree, pos, path, explicit)
    if (!found) return null
    const imported = found.file ? await namesIn(found.file.specifier) : []
    const word = state.sliceDoc(found.from, pos)
    if (context.aborted || !explicit && imported.some(({ label }) => label === word)) return null
    const options = [...found.options, ...imported]
    return options.length ? { from: found.from, options: options.map(({ label, about, boost }) => ({ label, detail: about, boost })) } : null
  }
  async function source(context: CompletionContext): Promise<CompletionResult | null> {
    const tools = assist()
    if (tools) {
      const answer = await fromTool(context, tools).catch(() => null)
      if (answer || context.aborted) return answer
    }
    if (analyzed && supportsContext(path)) return own(context)
    for (const offer of context.state.languageDataAt<unknown>('autocomplete', context.pos)) {
      const answer = typeof offer === 'function' ? await (offer as (context: CompletionContext) => CompletionResult | null | Promise<CompletionResult | null>)(context) : null
      if (answer?.options.length) return answer
    }
    return wordsIn(context, others())
  }
  return [
    autocompletion({ override: [source], icons: false, maxRenderedOptions: 60 }),
    Prec.high(keymap.of([{ key: 'Tab', run: acceptCompletion }])),
  ]
}

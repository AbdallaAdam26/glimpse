import { setDiagnostics, type Diagnostic as Shown } from '@codemirror/lint'
import { Prec, StateEffect, StateField } from '@codemirror/state'
import { EditorView, keymap, showTooltip, ViewPlugin, type Tooltip, type ViewUpdate } from '@codemirror/view'
import { serialize } from '../editor/endings'
import type { CodeAction, Command, Diagnostic, SignatureHelp, WorkspaceEdit } from '../tools/protocol'
import { fromPosition, showWords, toPosition, wordAt, type Assist } from './positions'

const setTip = StateEffect.define<{ kind: 'signature' | 'rename'; tooltip: Tooltip } | null>()

/** One small box at a time: what a function takes, or a new name for something. */
const tip = StateField.define<{ kind: 'signature' | 'rename'; tooltip: Tooltip } | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setTip)) return effect.value
    if (!value || !tr.docChanged) return value
    return value.kind === 'rename' ? null : { ...value, tooltip: { ...value.tooltip, pos: tr.changes.mapPos(value.tooltip.pos) } }
  },
  provide: field => showTooltip.from(field, value => value?.tooltip ?? null),
})

const close = (view: EditorView) => { if (view.state.field(tip)) view.dispatch({ effects: setTip.of(null) }) }

export function ask<T>(view: EditorView, assist: Assist, method: string, params: object, signal?: AbortSignal) {
  assist.client.sync(assist.uri, assist.identifier, serialize(view.state))
  return assist.client.request<T>(method, { textDocument: { uri: assist.uri }, ...params }, 12_000, signal)
}

function signatureView({ signatures, activeSignature = 0, activeParameter }: SignatureHelp) {
  const signature = signatures[activeSignature] ?? signatures[0]
  const current = signature.activeParameter ?? activeParameter ?? 0
  const parameter = signature.parameters?.[current ?? 0]
  const dom = document.createElement('div')
  dom.className = 'hint'
  const line = document.createElement('code')
  line.className = 'hint-code'
  const at = typeof parameter?.label === 'string'
    ? [signature.label.indexOf(parameter.label, signature.label.indexOf('(') + 1), 0] : parameter?.label ?? [-1, 0]
  if (typeof parameter?.label === 'string') at[1] = at[0] + parameter.label.length
  if (at[0] >= 0) {
    line.append(signature.label.slice(0, at[0]), Object.assign(document.createElement('strong'), { textContent: signature.label.slice(at[0], at[1]) }), signature.label.slice(at[1]))
  } else line.append(signature.label)
  dom.append(line)
  const words = parameter?.documentation ?? signature.documentation
  const text = typeof words === 'string' ? words : words && 'value' in words ? words.value : ''
  if (text) dom.append(...showWords(text.split('\n\n')[0].slice(0, 400)))
  if (signatures.length > 1) dom.append(Object.assign(document.createElement('small'), { textContent: (activeSignature + 1) + ' of ' + signatures.length + ' ways to call it' }))
  return dom
}

/** Shows what a function takes while its arguments are typed. */
const signatures = (assist: () => Assist | undefined) => ViewPlugin.fromClass(class {
  stop?: AbortController
  timer?: ReturnType<typeof setTimeout>
  constructor(readonly view: EditorView) {}
  update(update: ViewUpdate) {
    const active = update.state.field(tip)?.kind === 'signature'
    if (update.focusChanged && !update.view.hasFocus) {
      clearTimeout(this.timer)
      this.stop?.abort()
      // A view can't change again while it is updating.
      if (active) queueMicrotask(() => { if (this.view.dom.isConnected) close(this.view) })
      return
    }
    if (!update.docChanged && !(active && update.selectionSet)) return
    const typed = update.transactions.some(tr => tr.isUserEvent('input.type'))
    const { head } = update.state.selection.main
    const sign = update.state.sliceDoc(head - 1, head)
    const starts = typed && (assist()?.client.capabilities.signatureHelpProvider?.triggerCharacters ?? ['(', ',']).includes(sign)
    // Brackets close by themselves, so the caret ends up between them.
    if (active || starts || typed && sign === '(') this.look()
  }
  look() {
    clearTimeout(this.timer)
    this.timer = setTimeout(async () => {
      const tools = assist()
      if (!tools?.client.can('signatureHelpProvider')) return close(this.view)
      this.stop?.abort()
      const { signal } = this.stop = new AbortController()
      const { doc, selection } = this.view.state
      const pos = selection.main.head
      const help = await ask<SignatureHelp | null>(this.view, tools, 'textDocument/signatureHelp', { position: toPosition(doc, pos) }, signal).catch(() => null)
      if (signal.aborted || !this.view.dom.isConnected || this.view.state.field(tip)?.kind === 'rename') return
      if (!help?.signatures.length || this.view.state.selection.main.head !== pos) return close(this.view)
      this.view.dispatch({ effects: setTip.of({ kind: 'signature', tooltip: { pos, above: true, create: () => ({ dom: signatureView(help) }) } }) })
    }, 60)
  }
  destroy() { clearTimeout(this.timer); this.stop?.abort() }
})

/** A small field where the name is. Every use changes together. */
export async function startRename(view: EditorView, assist: Assist | undefined) {
  const word = wordAt(view.state, view.state.selection.main.head)
  if (!word) return
  if (!assist?.client.can('renameProvider')) return assist?.tell('The language tool for this file can’t rename names.')
  const before = view.state.sliceDoc(word.from, word.to)
  function create() {
    const dom = document.createElement('form')
    dom.className = 'rename'
    const input = Object.assign(document.createElement('input'), { value: before, spellcheck: false, autocomplete: 'off' })
    input.setAttribute('aria-label', 'New name for ' + before)
    dom.append(input, Object.assign(document.createElement('kbd'), { textContent: '⏎' }))
    const leave = () => { close(view); view.focus() }
    input.addEventListener('keydown', event => {
      event.stopPropagation()
      if (event.key === 'Escape') { event.preventDefault(); leave() }
    })
    input.addEventListener('blur', () => setTimeout(() => { if (view.dom.isConnected) close(view) }))
    dom.addEventListener('submit', async event => {
      event.preventDefault()
      const newName = input.value.trim()
      leave()
      if (!newName || newName === before) return
      try {
        const asking = ask<WorkspaceEdit | null>(view, assist!, 'textDocument/rename', { position: toPosition(view.state.doc, word!.from), newName })
        const seen = assist!.client.seen()
        const edit = await asking
        if (edit) await assist!.edit(edit, 'Renamed ' + before + ' to ' + newName, seen)
        else assist!.tell('“' + before + '” can’t be renamed.')
      } catch (reason) {
        assist!.tell('Couldn’t rename “' + before + '”. ' + (reason as Error).message)
      }
    })
    return { dom, mount: () => { input.focus(); input.select() } }
  }
  view.dispatch({ effects: setTip.of({ kind: 'rename', tooltip: { pos: word.from, above: false, create } }) })
}

export type Fix = { title: string; run: () => Promise<void> }

/** Ways the language tool can change the code at the caret or the highlighted lines. */
export async function fixesAt(view: EditorView, assist: Assist, problems: readonly Diagnostic[]): Promise<Fix[]> {
  const { from, to } = view.state.selection.main
  const { doc } = view.state
  const range = { start: toPosition(doc, from), end: toPosition(doc, to) }
  const line = (at: number) => doc.lineAt(at).number - 1
  const near = problems.filter(({ range: { start, end } }) => start.line <= line(to) && end.line >= line(from))
  const asking = ask<Array<CodeAction | Command> | null>(view, assist, 'textDocument/codeAction', { range, context: { diagnostics: near, triggerKind: 1 } })
  const { client } = assist
  const seen = client.seen()
  const found = await asking
  return (found ?? []).filter(action => !('disabled' in action && action.disabled))
    .sort((a, b) => Number('isPreferred' in b && !!b.isPreferred) - Number('isPreferred' in a && !!a.isPreferred)).slice(0, 14)
    .map(action => ({
      title: action.title,
      async run() {
        let full = action
        if (typeof action.command !== 'string' && !(action as CodeAction).edit) {
          full = await client.request<CodeAction>('codeAction/resolve', action).catch(() => action)
        }
        const { edit } = full as CodeAction
        if (edit && !await assist.edit(edit, action.title, seen)) return
        const command = typeof full.command === 'string' ? full as Command : full.command
        if (command) await client.request('workspace/executeCommand', { command: command.command, arguments: command.arguments }, 20_000)
      },
    }))
}

const levels = { 1: 'error', 2: 'warning', 3: 'info', 4: 'hint' } as const

/** Underlines what the language tool found, as long as it read this very text. */
export function showProblems(view: EditorView, assist: Assist, problems: readonly Diagnostic[]) {
  if (assist.client.text(assist.uri) !== serialize(view.state)) return
  const { doc } = view.state
  const shown: Shown[] = problems.map(({ range, message, severity = 1, source, code }) => {
    const from = fromPosition(doc, range.start)
    const to = Math.max(from, fromPosition(doc, range.end))
    return { from, to, message, severity: levels[severity], source: [source, code].filter(Boolean).join(' ') || undefined }
  })
  view.dispatch(setDiagnostics(view.state, shown))
}

export function assistance(assist: () => Assist | undefined) {
  return [
    tip, signatures(assist),
    Prec.high(keymap.of([{ key: 'Escape', run(view) {
      if (view.state.field(tip)?.kind !== 'signature') return false
      close(view)
      return true
    } }])),
    keymap.of([{ key: 'F2', run(view) { void startRename(view, assist()); return true } }, { key: 'Shift-F12', run(view) {
      const tools = assist()
      const word = wordAt(view.state, view.state.selection.main.head)
      if (tools && word) tools.uses(toPosition(view.state.doc, word.from), view.state.sliceDoc(word.from, word.to))
      return true
    } }]),
  ]
}

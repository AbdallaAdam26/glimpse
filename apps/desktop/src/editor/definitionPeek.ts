import { searchPanelOpen } from '@codemirror/search'
import { StateEffect, StateField, type EditorState } from '@codemirror/state'
import { EditorView, keymap, showTooltip, tooltips, ViewPlugin, type Tooltip } from '@codemirror/view'
import { importAtCaret, type OpenImport, type PeekImport } from './importAtCaret'
import { serialize } from './endings'
import { referenceNavigation } from './referenceNavigation'
import { referenceAtCaret } from './referenceHighlights'
import { sliceSource } from './sourceRanges'

const setPeek = StateEffect.define<Tooltip | null>()
const peek = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    if (tr.docChanged || tr.selection || tr.reconfigured) return null
    for (const effect of tr.effects) if (effect.is(setPeek)) return effect.value
    return value && searchPanelOpen(tr.state) ? null : value
  },
  provide: field => showTooltip.from(field),
})

function excerpt(state: EditorState, from: number, end: number) {
  const { doc } = state
  const line = doc.lineAt(from).number
  let to = Math.min(end, from + 480, doc.line(Math.min(line + 6, doc.lines)).to)
  if (to < end && /[\uD800-\uDBFF]/.test(doc.sliceString(to - 1, to))) to--
  const title = `Definition · Line ${line}${to < end ? ' · Truncated' : ''}`
  return { title, source: sliceSource(serialize(state), { from, to }) }
}

function display(view: EditorView, title: string, source: string) {
  const tooltip: Tooltip = {
    pos: view.state.selection.main.head,
    create() {
      const doc = view.dom.ownerDocument
      const dom = doc.createElement('div')
      dom.className = 'glimpse-definition-peek'
      dom.setAttribute('role', 'tooltip')
      const heading = doc.createElement('div')
      heading.textContent = title
      const code = doc.createElement('pre')
      code.textContent = source
      dom.append(heading, code)
      return { dom, offset: { x: 0, y: 4 } }
    },
  }
  view.dispatch({ effects: [setPeek.of(tooltip), EditorView.announce.of(title + '\n' + source)] })
  return true
}

export function definitionPeek(path: string) {
  let lookup: PeekImport | undefined
  let openImport: OpenImport | undefined
  let imported = false
  let pending: AbortController | undefined
  let lastLeft = 0, lastTop = 0
  let queuedScroll: { left: number, top: number } | undefined

  function rememberScroll({ scrollDOM }: EditorView) {
    const { scrollLeft: left, scrollTop: top } = scrollDOM
    queuedScroll = left !== lastLeft || top !== lastTop ? { left, top } : undefined
  }

  function cancel() {
    pending?.abort()
    pending = undefined
  }

  function dismiss(view: EditorView) {
    const waiting = !!pending
    cancel()
    if (!view.state.field(peek)) return waiting
    view.dispatch({ effects: setPeek.of(null) })
    return true
  }

  async function request(view: EditorView, read: PeekImport | OpenImport, item: Parameters<PeekImport>[0]) {
    const controller = new AbortController()
    pending = controller
    let result
    try {
      result = await read(item, controller.signal)
    } catch {
      return
    } finally {
      if (pending === controller) pending = undefined
    }
    if (!result || controller.signal.aborted || !view.hasFocus || lookup !== read) return
    const { relativePath, line, truncated, source } = result
    imported = true
    display(view, relativePath + ' · Line ' + line + (truncated ? ' · Truncated' : ''), source)
  }

  function workspace(view: EditorView, read?: PeekImport | OpenImport) {
    if (!read) return false
    const item = importAtCaret(view, path)
    if (!item) return false
    dismiss(view)
    rememberScroll(view)
    void request(view, read, item)
    return true
  }

  function open(view: EditorView) {
    cancel()
    const reference = referenceAtCaret(view)
    if (reference) {
      if (reference.index === 0) return false
      const { title, source } = excerpt(view.state, reference.from, reference.to)
      imported = false
      rememberScroll(view)
      return !!source && display(view, title, source)
    }
    return workspace(view, lookup)
  }

  const extension = [
    peek,
    tooltips({
      tooltipSpace(view) {
        const { clientWidth, clientHeight } = view.dom.ownerDocument.documentElement
        const tip = view.state.field(peek)
        const anchor = tip && view.coordsAtPos(tip.pos)
        const inset = anchor ? Math.max(0, Math.min(8, anchor.left, clientWidth - anchor.right)) : 0
        return { left: inset, top: inset, right: clientWidth - inset, bottom: clientHeight - inset }
      },
    }),
    referenceNavigation(view => workspace(view, openImport)),
    ViewPlugin.define(() => ({
      update(update) {
        if (pending && (update.docChanged || update.selectionSet || searchPanelOpen(update.state) ||
          update.transactions.some(tr => tr.reconfigured))) cancel()
      },
      destroy: cancel,
    })),
    keymap.of([{ key: 'Alt-F12', run: open }, { key: 'Escape', run: dismiss }]),
    EditorView.domEventObservers({
      scroll(event, view) {
        if (event.target === view.scrollDOM) {
          lastLeft = view.scrollDOM.scrollLeft
          lastTop = view.scrollDOM.scrollTop
          const queued = queuedScroll
          queuedScroll = undefined
          if (queued?.left === lastLeft && queued.top === lastTop) return
        }
        dismiss(view)
      },
      blur(_, view) { dismiss(view) },
    }),
  ]

  function configure(view: EditorView | null, next?: PeekImport, nextOpen?: OpenImport) {
    if (lookup === next && openImport === nextOpen) return
    lookup = next
    openImport = nextOpen
    if (view && imported) dismiss(view)
    else cancel()
  }

  return { extension, configure }
}

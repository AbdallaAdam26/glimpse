import type { EditorView, Panel } from '@codemirror/view'
import type { replacementSamples } from './replacementSamples'
import './replacementPanel.css'

type Preview = ReturnType<typeof replacementSamples>
type Decision = 'apply' | 'cancel' | 'invalidate'

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

function example(label: string, value: Preview['samples'][number]['before']) {
  const row = element('div')
  row.append(element('span', label), value.text ? element('code', value.text) : element('em', 'Empty'))
  if (value.clipped) row.append(element('small', '… truncated'))
  return row
}

export function reviewPanel(view: EditorView, message: string, preview: Preview, decide: (action: Decision) => void): Panel {
  const dom = element('section')
  dom.className = 'glimpse-replacements'
  dom.setAttribute('aria-label', 'Review replacements')
  const bar = element('div')
  const cancel = element('button', 'Cancel')
  const apply = element('button', 'Apply all')
  cancel.type = apply.type = 'button'
  cancel.onclick = () => decide('cancel')
  apply.onclick = () => decide('apply')
  bar.append(element('strong', message), cancel, apply)
  const list = element('ol')
  list.setAttribute('aria-label', 'Replacement samples')
  list.tabIndex = 0
  for (const { line, before, after } of preview.samples) {
    const item = element('li')
    item.append(element('b', 'L' + line), example('Before', before), example('After', after))
    list.append(item)
  }
  if (preview.count > preview.samples.length) bar.append(element('small', 'First ' + preview.samples.length + ' shown'))
  dom.append(bar, list)
  function invalidate(event: Event) {
    if (event.target instanceof HTMLInputElement && event.target.closest('.cm-search')) decide('invalidate')
  }
  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    decide('cancel')
  }
  function revealReview() {
    const group = dom.parentElement
    if (!group) return
    group.scrollTop = dom.offsetTop
    const active = view.root.activeElement
    if (active && dom.contains(active)) {
      const bottom = active.getBoundingClientRect().bottom - group.getBoundingClientRect().bottom
      if (bottom > 0) group.scrollTop += bottom + 4
    }
  }
  const resize = new ResizeObserver(() => {
    if (dom.contains(view.root.activeElement)) revealReview()
  })
  return {
    dom, top: true,
    mount() {
      view.dom.addEventListener('input', invalidate, true)
      view.dom.addEventListener('keydown', escape, true)
      cancel.focus()
      revealReview()
      if (dom.parentElement) resize.observe(dom.parentElement)
    },
    destroy() {
      resize.disconnect()
      view.dom.removeEventListener('input', invalidate, true)
      view.dom.removeEventListener('keydown', escape, true)
    },
  }
}

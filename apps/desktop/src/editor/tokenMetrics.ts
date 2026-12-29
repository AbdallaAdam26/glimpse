import { Compartment, Transaction } from '@codemirror/state'
import { EditorView, ViewPlugin } from '@codemirror/view'
import './typography.css'

const theme = new Compartment()
const measurementTheme = EditorView.theme({})

export function tokenMetrics(keys: readonly string[]) {
  const properties = [
    '--glimpse-font-size', '--glimpse-code-font', '--glimpse-code-leading', '--glimpse-code-ligatures',
    ...keys.flatMap(key => ['--' + key + '-weight', '--' + key + '-style']),
  ]
  return [theme.of([]), ViewPlugin.define(view => {
    const root = view.dom.ownerDocument.documentElement
    function current() {
      const style = getComputedStyle(view.dom)
      return properties.map(name => style.getPropertyValue(name)).join('|')
    }
    let previous = current()
    const observer = new MutationObserver(() => {
      const next = current()
      if (previous === next) return
      previous = next
      view.dispatch({
        effects: theme.reconfigure(theme.get(view.state) === measurementTheme ? [] : measurementTheme),
        annotations: Transaction.addToHistory.of(false),
      })
    })
    observer.observe(root, { attributeFilter: ['style', 'data-theme'] })
    for (let host = view.dom.parentElement; host && host !== root; host = host.parentElement) {
      observer.observe(host, { attributeFilter: ['style'] })
    }
    return { destroy: () => observer.disconnect() }
  })]
}

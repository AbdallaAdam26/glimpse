export function focusDocument() {
  if (!document.hasFocus() || document.querySelector('dialog[open]')) return
  const target = document.querySelector<HTMLElement>('#context[data-expanded] .diagram-size') ??
    document.querySelector<HTMLElement>('#primary-source [data-level="1"][aria-pressed=true], #primary-source .cm-content')
  target?.focus({ preventScroll: true })
}

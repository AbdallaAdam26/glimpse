import { useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent } from 'react'
import './fileHint.css'

function hintContent(button: HTMLButtonElement) {
  if (button.dataset.hint && !button.hasAttribute('aria-keyshortcuts')) return button.dataset.hint
  const [label, key, detail] = button.dataset.hint?.split(' · ') ?? []
  if (key) return <>{label} · <kbd>{key}</kbd>{detail && ' · ' + detail}</>
  const shortcut = button.querySelector('kbd')?.textContent
  if (shortcut) return <>{button.textContent?.slice(0, -shortcut.length)}<kbd>{shortcut}</kbd></>
  return label ?? button.textContent
}

function placeInToolbar(node: HTMLElement, rect: DOMRect) {
  const tools = document.querySelector('#primary-source .glimpse-tools')
  const levels = tools?.querySelector('.glimpse-levels')?.getBoundingClientRect()
  const actions = tools?.querySelector('.glimpse-tool-actions')?.getBoundingClientRect()
  if (!levels?.width || !actions?.width || levels.bottom <= actions.top) return false
  node.toggleAttribute('data-inline', true)
  const width = node.offsetWidth
  const space = actions.left - levels.right - width
  if (space < 9) {
    node.removeAttribute('data-inline')
    node.style.left = Math.max(6, Math.min(rect.left + (rect.width - node.offsetWidth) / 2, innerWidth - node.offsetWidth - 6)) + 'px'
    node.style.top = Math.max(levels.bottom, actions.bottom) + 8 + 'px'
    return true
  }
  const inset = Math.min(space / 2, 20)
  const preferred = rect.left + (rect.width - width) / 2
  node.style.left = Math.max(levels.right + inset, Math.min(preferred, actions.left - inset - width)) + 'px'
  node.style.top = levels.top + (levels.height - node.offsetHeight) / 2 + 'px'
  return true
}

export function useFileHint() {
  const [button, setButton] = useState<HTMLButtonElement>()
  const dismissed = useRef<HTMLButtonElement | null>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const clear = () => setButton(undefined)

  useLayoutEffect(() => {
    const node = tip.current
    if (!button || !node) return
    const rail = button.closest('.sidebar-rail')
    const list = button.closest('#project-files ul')
    const place = () => {
      node.removeAttribute('data-inline')
      const rect = button.getBoundingClientRect()
      if (!rect.width) return clear()
      if (rail) {
        const tools = document.querySelector('#primary-source .glimpse-tools')?.getBoundingClientRect()
        const center = rect.top + (rect.height - node.offsetHeight) / 2
        node.style.left = rail.getBoundingClientRect().right + 5 + 'px'
        node.style.top = Math.max(center, (tools?.bottom ?? 0) + 4) + 'px'
        return
      }
      if (list) {
        const bounds = list.getBoundingClientRect()
        const center = rect.top + rect.height / 2
        node.hidden = center < bounds.top || center > bounds.bottom
        node.style.left = Math.max(4, Math.min(bounds.right + 6, innerWidth - node.offsetWidth - 6)) + 'px'
        if (bounds.right + node.offsetWidth + 6 > innerWidth) node.style.top = (rect.bottom + node.offsetHeight + 6 < innerHeight ? rect.bottom + 3 : rect.top - node.offsetHeight - 3) + 'px'
        else node.style.top = Math.max(6, Math.min(center - node.offsetHeight / 2, innerHeight - node.offsetHeight - 6)) + 'px'
        return
      }
      const bar = button.closest('.document-bar')
      const title = bar?.parentElement?.querySelector('.title-drag')?.getBoundingClientRect()
      const controls = 88
      const margin = 6
      const inTitle = title && title.height >= node.offsetHeight && node.offsetWidth + controls + margin <= title.width
      if (bar && !inTitle && placeInToolbar(node, rect)) return
      const left = rect.left + (rect.width - node.offsetWidth) / 2
      node.style.left = Math.max(inTitle ? controls : margin, Math.min(innerWidth - node.offsetWidth - margin, left)) + 'px'
      const top = inTitle ? title.top + (title.height - node.offsetHeight) / 2 : rect.bottom + 5
      node.style.top = top + 'px'
    }
    const resize = () => document.activeElement === button ? place() : clear()
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      dismissed.current = button.matches(':hover') ? button : null
      clear()
    }
    const delayed = list || (rail && !button.matches(':focus-visible'))
    node.style.visibility = delayed ? 'hidden' : ''
    const timer = delayed ? window.setTimeout(() => { node.style.visibility = '' }, list ? 500 : 400) : undefined
    place()
    document.addEventListener('keydown', dismiss, true)
    list?.addEventListener('scroll', place)
    window.addEventListener('resize', resize)
    window.addEventListener('blur', clear)
    document.addEventListener('focusin', clear, true)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('keydown', dismiss, true)
      list?.removeEventListener('scroll', place)
      window.removeEventListener('resize', resize)
      window.removeEventListener('blur', clear)
      document.removeEventListener('focusin', clear, true)
    }
  }, [button])

  function show(event: FocusEvent | PointerEvent) {
    if ('pointerType' in event && event.pointerType === 'touch') return
    const target = event.target instanceof Element && event.target.closest<HTMLButtonElement>('button[data-hint], button:has(> kbd)')
    if (target && target.closest('#project-files ul')) {
      const label = target.querySelector('bdi span') ?? target.querySelector('bdi')
      if (!label || label.scrollWidth <= label.clientWidth) return clear()
    }
    if ('pointerType' in event && target === dismissed.current) return
    dismissed.current = null
    if (!('pointerType' in event) && target) {
      const from = event.relatedTarget
      if (from instanceof Element && from.closest('dialog')) return clear()
      if (!from && target.matches('[aria-controls="reading"], .command-entry')) return clear()
    }
    setButton(target && !target.disabled ? target : undefined)
  }

  return {
    hint: button && <span ref={tip} className="file-hint" role="tooltip">{hintContent(button)}</span>,
    events: {
      onFocus: show, onBlur: clear, onPointerMove: show, onClickCapture: clear,
      onPointerOut: (event: PointerEvent) => {
        const current = dismissed.current ?? button
        if (!current || !(event.target instanceof Node) || !current.contains(event.target)) return
        if (event.relatedTarget instanceof Node && current.contains(event.relatedTarget)) return
        dismissed.current = null
        clear()
      },
    },
  }
}

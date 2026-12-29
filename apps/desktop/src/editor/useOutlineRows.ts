import type { Text } from '@codemirror/state'
import type { OutlineListener } from './bufferDigest'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { SummaryRow } from './fileSummaries'
import { outlineColumn, type OutlineItem } from './outline'
import { outlineUpdates } from './outlineUpdates'
import { summaryTitle } from './summaryButton'

function scrollAnchor(list: HTMLDivElement) {
  let anchor = list.querySelector('button:focus')
  if (!anchor && !list.scrollTop) return
  const bounds = list.getBoundingClientRect()
  const rect = anchor?.getBoundingClientRect()
  if (!rect || rect.top >= bounds.bottom || rect.bottom <= bounds.top) {
    anchor = list.ownerDocument.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + 2)?.closest('button') ?? null
  }
  if (!anchor || !list.contains(anchor)) return
  const top = anchor.getBoundingClientRect().top
  return () => {
    if (anchor.isConnected) list.scrollTop += anchor.getBoundingClientRect().top - top
  }
}

export function useOutlineRows(observe: (listener: OutlineListener) => () => void) {
  const list = useRef<HTMLDivElement>(null)
  const restore = useRef<(() => void) | undefined>(undefined)
  const [items, setItems] = useState<OutlineItem[] | null>(null)
  const [details, setDetails] = useState<{ doc: Text, rows: Map<number, SummaryRow>, hints: boolean }>()
  useEffect(() => {
    let doc: Text | undefined
    const updates = outlineUpdates(setItems)
    const stop = observe((state, rows, enabled) => {
      if (list.current) restore.current = scrollAnchor(list.current)
      if (doc !== state.doc) {
        doc = state.doc
        updates.refresh(state)
      }
      setDetails({ doc: state.doc, rows: new Map(rows.map(row => [row.line, row])), hints: enabled })
    })
    return () => {
      updates.cancel()
      stop()
    }
  }, [observe])

  useLayoutEffect(() => {
    restore.current?.()
    restore.current = undefined
  }, [details])

  function describe(item: OutlineItem, doc?: Text) {
    if (!details || details.doc !== doc) return
    const row = details.rows.get(item.line)
    if (!row || item.name !== row.name || item.line > doc.lines ||
        doc.line(item.line).from + outlineColumn(item) - 1 !== row.offset) return
    const hint = details.hints ? row.hint : undefined
    return { text: row.summary, title: summaryTitle(row.summary, hint), marked: !!hint }
  }
  return { list, items, describe }
}

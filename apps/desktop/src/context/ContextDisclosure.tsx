import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { BlockContext } from '../editor/blockContext'

type Snapshot = { block: BlockContext; text: string; original?: string }
type Props = Snapshot & {
  className: string
  label: string
  region: string
  shortLabel?: string
  closeLabel?: string
  initiallyOpen?: boolean
  children: ReactNode
}

export function ContextDisclosure({ block, text, original, className, label, region, shortLabel, closeLabel, initiallyOpen, children }: Props) {
  const [snapshot, setSnapshot] = useState<(Snapshot & { resumed?: boolean }) | undefined>(() =>
    initiallyOpen ? { block, text, original, resumed: true } : undefined)
  const open = snapshot?.block === block && snapshot.text === text && snapshot.original === original
  const caption = open && closeLabel ? closeLabel : label
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    if (open && !snapshot.resumed) trigger.current?.scrollIntoView({ block: 'start' })
    if (!open && snapshot) setSnapshot(undefined)
  }, [open, snapshot])

  return <div className={className} onKeyDown={event => {
    if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.stopPropagation()
      event.preventDefault()
      setSnapshot(undefined)
      trigger.current?.focus()
    }
  }}>
    <button ref={trigger} className="action context-disclosure" aria-expanded={open} aria-controls={id}
      aria-label={shortLabel ? caption : undefined} title={shortLabel ? caption : undefined}
      onClick={() => setSnapshot(open ? undefined : { block, text, original })}>{open ? caption : shortLabel ?? caption}</button>
    <div id={id} role="region" aria-label={region} hidden={!open}>
      {open && children}
    </div>
  </div>
}

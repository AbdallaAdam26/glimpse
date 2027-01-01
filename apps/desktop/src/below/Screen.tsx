import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Icon } from '../ui/icons'
import type { Place } from '../shell/tasks'
import { Terminals } from './terminals'
import '@xterm/xterm/css/xterm.css'

export type Order = { id: number; title?: string; command?: string }

/** The terminals of one folder. `order` asks for a new one. */
export default function Screen({ folder, order, shown, onFind, onOpen, onEmpty, onEnded, onCloser }: {
  folder: string; order: Order; shown: boolean
  onFind: (place: Place) => Promise<Place | undefined>; onOpen: (place: Place) => void; onEmpty: () => void; onEnded: () => void
  /** Gives out a way to close the terminal in front. */
  onCloser: (close: () => void) => void
}) {
  const hooks = useRef({ onFind, onOpen, onEmpty, onEnded })
  useEffect(() => { hooks.current = { onFind, onOpen, onEmpty, onEnded } })
  const [terminals] = useState(() => new Terminals(folder, {
    find: place => hooks.current.onFind(place), open: place => hooks.current.onOpen(place),
    onEmpty: () => hooks.current.onEmpty(), onEnded: () => hooks.current.onEnded(),
  }))
  useSyncExternalStore(terminals.subscribe, terminals.get)
  const box = useRef<HTMLDivElement>(null)
  const done = useRef(0)
  const current = terminals.current()

  useEffect(() => {
    onCloser(() => terminals.close())
    return () => terminals.end()
  }, [])
  useEffect(() => {
    if (done.current === order.id) return
    done.current = order.id
    terminals.start(order.title, order.command)
  }, [order.id])
  useLayoutEffect(() => {
    if (!current || !box.current) return
    box.current.replaceChildren(current.host)
    terminals.fit()
    if (shown) current.term.focus()
  }, [current, shown])
  useEffect(() => {
    const watch = new ResizeObserver(() => terminals.fit())
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  return <div className="terminal" hidden={!shown}>
    <div className="terminal-box" ref={box} />
    {current?.problem && <p className="below-note" role="alert">{current.problem}</p>}
    {terminals.sessions.length > 1 && <ul className="terminal-list" aria-label="Open terminals">
      {terminals.sessions.map(({ id, title }) => <li key={id}>
        <button type="button" aria-pressed={id === terminals.active} title={title} onClick={() => terminals.select(id)}><Icon name="terminal" size={13} /><span>{title}</span></button>
        <button type="button" className="more" aria-label={'Close ' + title} onClick={() => terminals.close(id)}><Icon name="close" size={12} /></button>
      </li>)}
    </ul>}
  </div>
}

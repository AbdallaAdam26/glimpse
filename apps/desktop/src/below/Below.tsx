import type { ReactNode } from 'react'
import { IconButton } from '../ui/controls'
import { command } from '../shortcuts'

export type BelowView = 'terminal' | 'problems' | 'uses'

/** What sits under the code: terminals, problems, and where a name is used. */
export function Below({ view, problems, uses, onView, onAdd, onRun, onClose, children }: {
  view: BelowView; problems: number; uses?: string
  onView: (view: BelowView) => void; onAdd: () => void; onRun: (at: { x: number; y: number }) => void; onClose: () => void; children: ReactNode
}) {
  const tab = (name: BelowView, label: string, count?: number) => <button type="button" role="tab" aria-selected={view === name} onClick={() => onView(name)}>
    {label}{!!count && <small>{count}</small>}
  </button>
  return <section className="below" aria-label="Under the code">
    <header>
      <div role="tablist" aria-label="Under the code">
        {tab('terminal', 'Terminal')}{tab('problems', 'Problems', problems)}{uses && tab('uses', 'Uses of ' + uses)}
      </div>
      <IconButton icon="run" label="Run something" onClick={event => {
        const { left, bottom } = event.currentTarget.getBoundingClientRect()
        onRun({ x: left, y: bottom + 4 })
      }} />
      {view === 'terminal' && <IconButton icon="add" label="New terminal" onClick={onAdd} />}
      <IconButton icon="close" label="Hide" shortcut={view === 'terminal' ? '⌃`' : view === 'problems' ? command + '⇧M' : undefined} onClick={onClose} />
    </header>
    {children}
  </section>
}

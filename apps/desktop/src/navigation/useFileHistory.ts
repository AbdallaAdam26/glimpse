import { useState } from 'react'
import { readingVisit, type ReadingVisit } from './readingVisit'

const limit = 32
type History = { id?: string; visits: ReadingVisit[]; index: number }
export type Destination = { visit: ReadingVisit; preferPin?: boolean }
export type FileSteps = {
  previous?: () => void
  next?: () => void
  history?: { files: string[]; prior: string[]; open: (path: string, preferPin?: boolean) => Promise<boolean> }
}

export function useFileHistory(id: string | undefined, path: string | undefined,
  open: (destination: Destination) => Promise<boolean>, report: (error: string) => void) {
  const [history, setHistory] = useState<History>({ id, visits: [], index: -1 })
  if (history.id !== id) setHistory({ id, visits: [], index: -1 })
  const { visits, index } = history
  const active = id && history.id === id && path && visits[index]?.path === path ? visits[index] : undefined

  function record(workspaceId: string, target: string, destination?: Destination) {
    setHistory(current => {
      if (current.id !== workspaceId) return current
      const { visits, index } = current
      if (destination) {
        const at = visits.indexOf(destination.visit)
        if (at < 0) return current
        if (!destination.preferPin) return { ...current, index: at }
        const updated = visits.slice()
        updated[at] = readingVisit(target)
        return { ...current, visits: updated, index: at }
      }
      if (visits[index]?.path === target) return current
      const previous = visits.slice(0, index + 1).filter(item => item.path !== target)
      const updated = [...previous, readingVisit(target)].slice(-limit)
      return { id: workspaceId, visits: updated, index: updated.length - 1 }
    })
  }

  function step(at: number) {
    const visit = visits[at]
    if (active && visit) return () => open({ visit }).catch(reason => report(`Couldn’t open ${visit.path}. ${reason}`))
  }

  const steps: FileSteps = { previous: step(index - 1), next: step(index + 1) }
  if (active && visits.length > 1) {
    steps.history = {
      prior: visits.slice(0, index).reverse().map(visit => visit.path),
      files: visits.filter(visit => visit !== active).map(visit => visit.path),
      async open(path, preferPin) {
        const visit = visits.find(item => item.path === path)
        return visit && visit !== active ? open({ visit, preferPin }) : false
      },
    }
  }
  return { active, record, steps }
}

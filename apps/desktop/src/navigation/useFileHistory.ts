import { useState } from 'react'
import { readingVisit, type ReadingVisit } from './readingVisit'

const limit = 32
type History = { id?: string; visits: ReadingVisit[]; index: number }
export type FileSteps = { previous?: () => void; next?: () => void }

export function useFileHistory(id: string | undefined, path: string | undefined, open: (visit: ReadingVisit) => void) {
  const [history, setHistory] = useState<History>({ id, visits: [], index: -1 })
  if (history.id !== id) setHistory({ id, visits: [], index: -1 })
  const { visits, index } = history
  const active = id && path && visits[index]?.path === path ? visits[index] : undefined

  function record(workspaceId: string, target: string, destination?: ReadingVisit) {
    setHistory(current => {
      if (current.id !== workspaceId) return current
      const { visits, index } = current
      if (destination) {
        const at = visits.indexOf(destination)
        return at < 0 ? current : { ...current, index: at }
      }
      if (visits[index]?.path === target) return current
      const previous = visits.slice(0, index + 1).filter(item => item.path !== target)
      const updated = [...previous, readingVisit(target)].slice(-limit)
      return { id: workspaceId, visits: updated, index: updated.length - 1 }
    })
  }

  function step(at: number) {
    const visit = visits[at]
    return active && visit ? () => open(visit) : undefined
  }

  return { active, record, steps: { previous: step(index - 1), next: step(index + 1) } }
}

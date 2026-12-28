import { useLayoutEffect, useMemo, useState } from 'react'
import { explanationSource } from '../editor/explanationSource'
import { sourceWarnings } from '../editor/sourceWarnings'
import type { BlockExplanationProps } from './BlockExplanation'
import { matchesWorkspace } from './accessWorkspace'
import { requestExplanation, type Outcome } from './requestExplanation'

export type { ResolveExplanation } from './requestExplanation'

const settleMs = 400

function reviewSelection({ path, text, block }: Pick<BlockExplanationProps, 'path' | 'text' | 'block'>) {
  const snapshot = block && explanationSource(path, text, block)
  if (!snapshot) return
  let warnings: ReturnType<typeof sourceWarnings> | undefined
  return { ...snapshot, warnings: () => (warnings ??= sourceWarnings(snapshot.source)) }
}

export type ReviewedSelection = NonNullable<ReturnType<typeof reviewSelection>>

export function useExplanation({ block, path, text, resolve, workspace }: BlockExplanationProps) {
  const needed = workspace ? matchesWorkspace(path, workspace) : !!resolve
  const snapshot = useMemo(() => needed ? reviewSelection({ block, path, text }) : undefined,
    [needed, block, block?.revision, path, text])
  const selection = useMemo(() => snapshot && resolve ? {
    snapshot, resolve, id: workspace?.id, relativePath: workspace?.relativePath,
  } : undefined, [snapshot, resolve, workspace?.id, workspace?.relativePath])
  const [result, setResult] = useState<{ selection: typeof selection; outcome: Outcome; retry?: () => void }>()

  useLayoutEffect(() => {
    setResult(undefined)
    if (!selection) return
    let active: AbortController | undefined

    const start = (current: ReviewedSelection) => {
      if (current.warnings().length) return
      const controller = new AbortController()
      active = controller
      const retry = () => {
        if (active !== controller) return
        active = undefined
        controller.abort()
        setResult(undefined)
        if (workspace?.id !== selection.id || workspace?.relativePath !== selection.relativePath ||
            (workspace && !matchesWorkspace(path, workspace))) return
        const next = reviewSelection({ block, path, text })
        const previous = selection.snapshot
        if (!next || next.revision !== previous.revision || next.source !== previous.source ||
            next.from !== previous.from || next.to !== previous.to || next.line !== previous.line) return
        start(next)
      }
      void requestExplanation(current, selection.resolve, controller, outcome => {
        if (active !== controller) return
        setResult(outcome ? { selection, outcome, retry: outcome === 'unavailable' ? retry : undefined } : undefined)
      })
    }

    const timer = window.setTimeout(() => start(selection.snapshot), settleMs)
    return () => {
      clearTimeout(timer)
      const previous = active
      active = undefined
      previous?.abort()
    }
  }, [selection])

  const outcome = result?.selection === selection ? result?.outcome : undefined
  return {
    snapshot,
    retry: outcome === 'unavailable' ? result?.retry : undefined,
    explanation: typeof outcome === 'object' ? outcome : undefined,
    status: typeof outcome === 'string' ? outcome : undefined,
  }
}

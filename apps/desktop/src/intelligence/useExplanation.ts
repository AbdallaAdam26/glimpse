import { useLayoutEffect, useMemo, useRef, useState } from 'react'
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

export function useExplanation({ block, path, text, resolve, workspace, localOnly = false }: BlockExplanationProps) {
  const needed = !localOnly && (workspace ? matchesWorkspace(path, workspace) : !!resolve)
  const snapshot = useMemo(() => needed ? reviewSelection({ block, path, text }) : undefined,
    [needed, block, block?.revision, path, text])
  const latest = useRef({ block, workspace })
  useLayoutEffect(() => {
    latest.current = { block, workspace }
  }, [block, workspace])
  const selection = useMemo(() => snapshot && resolve ? {
    snapshot, resolve, id: workspace?.id, relativePath: workspace?.relativePath,
  } : undefined, [path, text, snapshot?.revision, snapshot?.from, snapshot?.to, snapshot?.line,
    snapshot?.source, resolve, workspace?.id, workspace?.relativePath])
  const [result, setResult] = useState<{
    selection: typeof selection
    outcome: Outcome | 'cancelled'
    action?: () => void
  }>()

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
        const { block, workspace } = latest.current
        if (workspace?.id !== selection.id || workspace?.relativePath !== selection.relativePath ||
            (workspace && !matchesWorkspace(path, workspace))) return
        const next = reviewSelection({ block, path, text })
        const previous = selection.snapshot
        if (!next || next.revision !== previous.revision || next.source !== previous.source ||
            next.from !== previous.from || next.to !== previous.to || next.line !== previous.line) return
        start(next)
      }
      const cancel = () => {
        if (active !== controller || controller.signal.aborted) return
        controller.abort()
        if (active === controller) setResult({ selection, outcome: 'cancelled', action: retry })
      }
      void requestExplanation(current, selection.resolve, controller, outcome => {
        if (active !== controller) return
        const canRetry = outcome === 'unavailable' || outcome === 'invalid'
        const action = outcome === 'pending' ? cancel : canRetry ? retry : undefined
        setResult(outcome ? { selection, outcome, action } : undefined)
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

  const current = result?.selection === selection ? result : undefined
  const outcome = current?.outcome
  return {
    snapshot: selection?.snapshot ?? snapshot,
    action: current?.action,
    explanation: typeof outcome === 'object' ? outcome : undefined,
    status: typeof outcome === 'string' ? outcome : undefined,
  }
}

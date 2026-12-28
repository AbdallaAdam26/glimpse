import { useLayoutEffect, useMemo, useState } from 'react'
import { explanationSource } from '../editor/explanationSource'
import { sourceWarnings } from '../editor/sourceWarnings'
import type { BlockExplanationProps } from './BlockExplanation'
import { readExplanation, type Explanation, type ExplanationTarget } from './explanation'

export type ResolveExplanation = (target: ExplanationTarget, signal: AbortSignal) => Promise<string>

const settleMs = 400
const timeoutMs = 15_000
type Outcome = 'pending' | 'unavailable' | Explanation

function reviewSelection({ path, text, block }: Pick<BlockExplanationProps, 'path' | 'text' | 'block'>) {
  const snapshot = block && explanationSource(path, text, block)
  if (!snapshot) return
  let warnings: ReturnType<typeof sourceWarnings> | undefined
  return { ...snapshot, warnings: () => (warnings ??= sourceWarnings(snapshot.source)) }
}

export type ReviewedSelection = NonNullable<ReturnType<typeof reviewSelection>>

export function useExplanation({ block, path, text, resolve, workspace }: BlockExplanationProps) {
  const needed = !!resolve || !!workspace
  const snapshot = useMemo(() => needed ? reviewSelection({ block, path, text }) : undefined,
    [needed, block, block?.revision, path, text])
  const selection = useMemo(() => snapshot && resolve ? { snapshot, resolve } : undefined,
    [snapshot, resolve, workspace?.id, workspace?.relativePath])
  const [result, setResult] = useState<{ selection: typeof selection; outcome: Outcome }>()

  useLayoutEffect(() => {
    setResult(undefined)
    if (!selection) return
    const { snapshot, resolve } = selection
    const controller = new AbortController()
    const { signal } = controller

    async function read() {
      if (signal.aborted || snapshot.warnings().length) return
      const { source, line, revision, from, to } = snapshot
      const target = Object.freeze({
        requestId: crypto.getRandomValues(new Uint32Array(4)).join('-'),
        revision, from, to,
      })
      timer = window.setTimeout(() => {
        controller.abort()
        setResult({ selection, outcome: 'unavailable' })
      }, timeoutMs)
      try {
        const request = resolve(target, signal)
        if (!signal.aborted) setResult({ selection, outcome: 'pending' })
        const response = await request
        if (signal.aborted) return
        const reply = readExplanation(response, target, source, line)
        setResult(reply === 'stale' ? undefined : { selection, outcome: reply ?? 'unavailable' })
      } catch {
        if (!signal.aborted) setResult({ selection, outcome: 'unavailable' })
      } finally {
        clearTimeout(timer)
      }
    }

    let timer = window.setTimeout(read, settleMs)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [selection])

  const outcome = result?.selection === selection ? result?.outcome : undefined
  return {
    snapshot,
    explanation: typeof outcome === 'object' ? outcome : undefined,
    status: typeof outcome === 'string' ? outcome : undefined,
  }
}

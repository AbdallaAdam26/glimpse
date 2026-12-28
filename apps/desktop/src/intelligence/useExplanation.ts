import { useLayoutEffect, useMemo, useState } from 'react'
import { explanationSource } from '../editor/explanationSource'
import { sourceWarnings } from '../editor/sourceWarnings'
import type { BlockExplanationProps } from './BlockExplanation'
import { validateExplanation, type Explanation, type ExplanationTarget } from './explanation'

export type ResolveExplanation = (target: ExplanationTarget, signal: AbortSignal) => Promise<string>

const settleMs = 400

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
  const [result, setResult] = useState<{ selection: typeof selection; explanation: Explanation }>()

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
      let response: unknown
      try {
        response = await resolve(target, signal)
      } catch {
        return
      }
      if (signal.aborted) return
      const explanation = validateExplanation(response, target, source, line)
      if (explanation) setResult({ selection, explanation })
    }

    const timer = setTimeout(read, settleMs)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [selection])

  return { snapshot, explanation: result && result.selection === selection ? result.explanation : undefined }
}

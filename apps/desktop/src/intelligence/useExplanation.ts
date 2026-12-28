import { useLayoutEffect, useMemo, useState } from 'react'
import { explanationSource } from '../editor/explanationSource'
import type { BlockExplanationProps } from './BlockExplanation'
import { validateExplanation, type Explanation, type ExplanationTarget } from './explanation'

export type ResolveExplanation = (target: ExplanationTarget, signal: AbortSignal) => Promise<string>

const settleMs = 400

export function useExplanation({ block, path, text, resolve, workspace }: BlockExplanationProps) {
  const selection = useMemo(() => block && resolve ? { block, path, text, resolve } : undefined,
    [block, block?.revision, path, text, resolve, workspace?.id, workspace?.relativePath])
  const [result, setResult] = useState<{ selection: typeof selection; explanation: Explanation }>()

  useLayoutEffect(() => {
    setResult(undefined)
    if (!selection) return
    const { block, path, text, resolve } = selection
    const controller = new AbortController()
    const { signal } = controller

    async function read() {
      const snapshot = explanationSource(path, text, block)
      if (!snapshot || signal.aborted) return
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

  if (result && result.selection === selection) return result.explanation
}

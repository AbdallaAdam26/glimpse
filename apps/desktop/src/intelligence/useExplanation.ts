import { useEffect, useState } from 'react'
import type { BlockContext } from '../editor/blockContext'
import { explanationSource } from '../editor/explanationSource'
import { validateExplanation, type Explanation, type ExplanationTarget } from './explanation'

export type ResolveExplanation = (target: ExplanationTarget, signal: AbortSignal) => Promise<string>

type Selection = { block: BlockContext | null; path: string; text: string; resolve?: ResolveExplanation }

export function useExplanation({ block, path, text, resolve }: Selection) {
  const [result, setResult] = useState<Selection & { explanation: Explanation }>()

  useEffect(() => {
    setResult(undefined)
    if (!block || !resolve) return
    const snapshot = explanationSource(path, text, block)
    if (!snapshot) return
    const { source, line, revision, from, to } = snapshot
    const target = Object.freeze({
      requestId: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      revision, from, to,
    })
    const controller = new AbortController()
    const { signal } = controller
    async function read(load: ResolveExplanation) {
      let response: unknown
      try {
        response = await load(target, signal)
      } catch {
        return
      }
      if (signal.aborted) return
      const explanation = validateExplanation(response, target, source, line)
      if (explanation) setResult({ block, path, text, resolve, explanation })
    }
    void read(resolve)
    return () => controller.abort()
  }, [block, path, text, resolve])

  if (result && result.block === block && result.path === path &&
      result.text === text && result.resolve === resolve) return result.explanation
}

import { useCallback, useLayoutEffect, useState } from 'react'
import { explanationEvidence } from '../editor/explanationEvidence'
import type { BlockExplanationProps } from './BlockExplanation'

type Evidence = { line: number; excerpt: string }

export function useEvidence({ path, text, block, workspace }: BlockExplanationProps) {
  const [evidence, setEvidence] = useState<Evidence>()

  const onEvidence = useCallback((line: number | undefined) => {
    if (!block || line === undefined) return setEvidence(undefined)
    const excerpt = explanationEvidence(path, text, block, line)
    setEvidence(excerpt ? { line, excerpt } : undefined)
  }, [path, text, block, block?.revision, workspace?.id, workspace?.relativePath])

  useLayoutEffect(() => {
    setEvidence(undefined)
  }, [onEvidence])

  return { evidence, onEvidence }
}

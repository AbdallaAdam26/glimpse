import { useLayoutEffect, useMemo, useState } from 'react'
import { explanationEvidence } from '../editor/explanationEvidence'
import type { BlockExplanationProps } from './BlockExplanation'

type Evidence = { owner: 'local' | 'provider'; line: number; excerpt: string }

export function useEvidence({ path, text, block, workspace, resolve }: BlockExplanationProps) {
  const [evidence, setEvidence] = useState<Evidence>()

  const handlers = useMemo(() => {
    function handler(owner: Evidence['owner']) {
      return (line: number | undefined) => {
        if (!block || line === undefined) {
          setEvidence(current => current?.owner === owner ? undefined : current)
          return
        }
        const excerpt = explanationEvidence(path, text, block, line)
        setEvidence(excerpt ? { owner, line, excerpt } : undefined)
      }
    }
    return { local: handler('local'), provider: handler('provider') }
  }, [path, text, block, block?.revision, workspace?.id, workspace?.relativePath, resolve])

  useLayoutEffect(() => {
    setEvidence(undefined)
  }, [handlers])

  return { evidence, handlers }
}

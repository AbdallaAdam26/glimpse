import { useLayoutEffect, useMemo, useState } from 'react'
import { explanationEvidence } from '../editor/explanationEvidence'
import type { BlockExplanationProps } from './BlockExplanation'
import { useReportedLine } from './useReportedLine'

type Evidence = { scope: symbol; owner: 'local' | 'provider'; line: number; excerpt: string }

export function useEvidence({ path, text, block, workspace, onEvidenceLine }: BlockExplanationProps, hasProvider: boolean) {
  const [current, setEvidence] = useState<Evidence>()

  const handlers = useMemo(() => {
    const scope = Symbol()
    function handler(owner: Evidence['owner']) {
      return (line: number | undefined) => {
        if (!block || line === undefined) {
          setEvidence(active => active?.scope === scope && active.owner === owner ? undefined : active)
          return
        }
        const excerpt = explanationEvidence(path, text, block, line)
        setEvidence(excerpt ? { scope, owner, line, excerpt } : undefined)
      }
    }
    return { scope, local: handler('local'), provider: handler('provider') }
  }, [path, text, block, block?.revision, workspace?.id, workspace?.relativePath])

  const evidence = current?.scope === handlers.scope && (current.owner === 'local' || hasProvider) ? current : undefined
  useLayoutEffect(() => {
    if (current && !evidence) setEvidence(undefined)
  }, [current, evidence])

  useReportedLine(evidence?.line, onEvidenceLine)
  return { evidence, handlers }
}

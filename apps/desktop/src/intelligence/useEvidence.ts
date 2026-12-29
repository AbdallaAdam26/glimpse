import { useCallback, useLayoutEffect, useMemo, useState } from 'react'
import { explanationEvidence } from '../editor/explanationEvidence'
import type { BlockExplanationProps } from './BlockExplanation'
import type { Explanation } from './explanation'
import { providerExcerpt, type Preview } from './providerExcerpt'
import { useReportedLine } from './useReportedLine'

type Evidence = Preview & { scope: symbol; owner: 'local' | 'provider'; line: number }

export function useEvidence({ path, text, block, workspace, onEvidenceLine }: BlockExplanationProps, explanation?: Explanation) {
  const [current, setEvidence] = useState<Evidence>()
  const scope = useMemo(() => Symbol(), [path, text, block, block?.revision, workspace?.id, workspace?.relativePath])

  const handler = useCallback((owner: Evidence['owner'], line?: number, preview?: Preview) => {
    if (line === undefined || !preview) {
      setEvidence(active => active?.scope === scope && active.owner === owner ? undefined : active)
      return
    }
    setEvidence({ scope, owner, line, ...preview })
  }, [scope])

  const local = useCallback((line?: number) => {
    const excerpt = block && line !== undefined ? explanationEvidence(path, text, block, line) : undefined
    handler('local', line, excerpt ? { excerpt } : undefined)
  }, [handler, path, text, block])

  const provider = useCallback((line?: number, row?: Explanation['summary']) => {
    const preview = block && explanation && row && row.line === line
      ? providerExcerpt(path, text, block, explanation, row) : undefined
    handler('provider', line, preview)
  }, [handler, path, text, block, explanation])

  const evidence = current?.scope === scope && (current.owner === 'local' || explanation) ? current : undefined
  useLayoutEffect(() => {
    if (current && !evidence) setEvidence(undefined)
  }, [current, evidence])

  useReportedLine(evidence?.line, onEvidenceLine)
  return { evidence, handlers: { local, provider } }
}

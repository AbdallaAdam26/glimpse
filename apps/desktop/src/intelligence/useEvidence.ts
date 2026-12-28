import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { explanationEvidence } from '../editor/explanationEvidence'
import type { BlockExplanationProps } from './BlockExplanation'

type Evidence = { scope: symbol; owner: 'local' | 'provider'; line: number; excerpt: string }
type Report = NonNullable<BlockExplanationProps['onEvidenceLine']>

function useReportedLine(line: number | undefined, report?: Report) {
  const active = useRef<{ line: number; report: Report } | undefined>(undefined)

  useLayoutEffect(() => {
    const previous = active.current
    if (line === undefined || !report) {
      active.current = undefined
      previous?.report(undefined)
      return
    }
    active.current = { line, report }
    if (previous?.line !== line) report(line)
  }, [line, report])

  useLayoutEffect(() => () => {
    active.current?.report(undefined)
    active.current = undefined
  }, [])
}

export function useEvidence({ path, text, block, workspace, resolve, onEvidenceLine }: BlockExplanationProps) {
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
  }, [path, text, block, block?.revision, workspace?.id, workspace?.relativePath, resolve])

  useLayoutEffect(() => {
    setEvidence(undefined)
  }, [handlers])

  const evidence = current?.scope === handlers.scope ? current : undefined
  useReportedLine(evidence?.line, onEvidenceLine)
  return { evidence, handlers }
}

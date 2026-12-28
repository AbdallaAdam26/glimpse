import { useLayoutEffect, useMemo, useState } from 'react'
import type { BlockContext } from '../editor/blockContext'
import type { WorkspaceFile } from '../search/search'

export type ReportLine = (line: number | undefined) => void
export type EvidenceHandlers = ReturnType<typeof useEvidenceLine>['handlers']
type Highlight = { owner: ReportLine; line: number }

export function useEvidenceLine(block: BlockContext | null, path: string, text: string, workspace?: WorkspaceFile) {
  const [active, setActive] = useState<Highlight>()
  const handlers = useMemo(() => {
    function reporter(): ReportLine {
      const report: ReportLine = line => {
        if (line === undefined || !Number.isSafeInteger(line) || line < 1) {
          setActive(current => current?.owner === report ? undefined : current)
        } else {
          setActive(current => current?.owner === report && current.line === line ? current : { owner: report, line })
        }
      }
      return report
    }
    return {
      claim: reporter(), row: reporter(), walkthrough: reporter(),
      flow: reporter(), relationships: reporter(), callPath: reporter(), callers: reporter(),
    }
  }, [block, block?.revision, path, text, workspace?.id, workspace?.relativePath])

  useLayoutEffect(() => {
    if (!block) return
    const clear = () => setActive(undefined)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('blur', clear)
      clear()
    }
  }, [handlers])

  const current = active && Object.values(handlers).includes(active.owner)
  return { handlers, line: block && current ? active.line : undefined }
}

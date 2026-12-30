import { useCallback, useState } from 'react'
import { SourceInsights } from '../context/SourceInsights'
import { EvidencePreview } from './EvidencePreview'
import type { Explanation } from './explanation'
import { selectionExcerpt, type Preview } from './providerExcerpt'
import type { ReviewedSelection } from './useExplanation'

type Props = { result: Explanation; selection: ReviewedSelection; jump: (line: number) => void }

export function GoAnswer({ result, selection, jump }: Props) {
  const [preview, setPreview] = useState<Preview & { line: number }>()
  const show = useCallback((line?: number, row?: Explanation['summary']) => {
    const excerpt = row && row.line === line && selectionExcerpt(selection.source, result, row)
    setPreview(excerpt && line !== undefined ? { line, ...excerpt } : undefined)
  }, [selection, result])

  return <div className="go-answer" role="group" aria-label="OpenCode Go explanation" tabIndex={-1} data-next="">
    <strong>OpenCode Go explanation</strong>
    <SourceInsights {...result} jump={jump} onEvidence={show} />
    <div aria-live="polite">{preview && <EvidencePreview evidence={preview} />}</div>
    <div>Check each claim against its linked line.</div>
  </div>
}

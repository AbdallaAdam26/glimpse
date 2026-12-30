import { useCallback, useState } from 'react'
import { FileIcon } from '../navigation/FileIcon'
import { SourceInsights } from '../context/SourceInsights'
import { EvidencePreview } from './EvidencePreview'
import type { Explanation } from './explanation'
import { selectionExcerpt, type Preview } from './providerExcerpt'
import type { ReviewedSelection } from './useExplanation'
import './answer.css'

type Props = { result: Explanation; selection: ReviewedSelection; jump: (line: number) => void }

export function GoAnswer({ result, selection, jump }: Props) {
  const [preview, setPreview] = useState<Preview & { line: number }>()
  const show = useCallback((line?: number, row?: Explanation['summary']) => {
    const excerpt = row && row.line === line && selectionExcerpt(selection.source, result, row)
    setPreview(excerpt && line !== undefined ? { line, ...excerpt } : undefined)
  }, [selection, result])

  return <div className="review-answer go-answer" role="group" aria-label="OpenCode Go explanation" tabIndex={-1} data-next="">
    <strong><FileIcon name="outline" />OpenCode Go explanation</strong>
    <SourceInsights {...result} jump={jump} onEvidence={show} />
    <div aria-live="polite">{preview && <EvidencePreview evidence={preview} />}</div>
    <div className="answer-hint">Select a claim to check its source.</div>
  </div>
}

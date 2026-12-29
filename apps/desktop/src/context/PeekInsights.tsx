import { useMemo } from 'react'
import { importInsights } from '../editor/importInsights'
import type { readPanelDefinition } from './peek'
import type { ReportLine } from './useEvidenceLine'
import { SourceInsights } from './SourceInsights'

type Props = {
  excerpt: NonNullable<Awaited<ReturnType<typeof readPanelDefinition>>['excerpt']>
  relativePath: string
  imported: string
}

function explain({ excerpt, relativePath, imported }: Props) {
  try {
    const result = importInsights(excerpt.text, relativePath, imported)
    if (!result) return
    const visible = ({ line }: { line: number }) => line >= excerpt.line &&
      line < excerpt.line + excerpt.rows.length && !excerpt.shortened.has(line)
    const sentence = result.summary ?? result.insights?.find(item => item.kind === 'behavior')
    const summary = sentence && visible(sentence) ? sentence : undefined
    const details = result.insights ?? []
    const insights = details.filter(visible)
    return {
      summary,
      insights,
      partial: result.partial,
      omitted: sentence !== summary || details.length > insights.length,
    }
  } catch {
    return
  }
}

export default function PeekInsights({ excerpt, relativePath, imported, reveal, onEvidenceLine }: Props & {
  onEvidenceLine: ReportLine
  reveal: (line: number) => void
}) {
  const info = useMemo(() => explain({ excerpt, relativePath, imported }), [excerpt, relativePath, imported])
  if (!info) return null

  return <div className="peek-insights" role="group" aria-label="Imported function">
    <div>Imported function · {imported}</div>
    <SourceInsights imported summary={info.summary} insights={info.insights} jump={reveal} onEvidence={onEvidenceLine} />
    {info.partial && <div>Partial insights</div>}
    {info.omitted && <div>Some insights omitted · Evidence outside the visible excerpt.</div>}
  </div>
}

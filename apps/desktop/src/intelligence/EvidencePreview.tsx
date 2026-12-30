import type { Preview } from './providerExcerpt'

export function EvidencePreview({ evidence }: { evidence: Preview & { line: number } }) {
  const mark = evidence.mark
  return <div className="explanation-evidence">
    <small>L{evidence.line}</small>
    <code>{mark ? <>
      {evidence.excerpt.slice(0, mark.from)}
      <mark>{evidence.excerpt.slice(mark.from, mark.to)}</mark>
      {evidence.excerpt.slice(mark.to)}
    </> : evidence.excerpt}</code>
  </div>
}

type Props = {
  id: string
  text: string
  line: number
  anchor: string
  explanation: string
  jump: (line: number) => void
}

const limit = 160

function anchorOffset(row: string, anchor: string) {
  if (!anchor.startsWith('case ') || !anchor.endsWith(':')) return row.indexOf(anchor)
  const literal = anchor.slice(5, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return row.search(new RegExp('\\bcase\\b\\s*(?:' + literal + '\\s*(?=:|$)|$)', 'u'))
}

function excerpt(text: string, line: number, anchor: string) {
  const breaks = /\r\n?|\n/g
  for (let n = 1; n < line; n++) {
    if (!breaks.test(text)) return
  }
  const start = breaks.lastIndex
  const row = text.slice(start, breaks.exec(text)?.index)
  if (!row.trim()) return
  const from = Math.max(0, Math.min(anchorOffset(row, anchor) - 24, row.length - limit))
  const source = row.slice(from, from + limit).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '')
  return { source, shortened: row.length > limit }
}

export function BranchDetails({ id, text, line, anchor, explanation, jump }: Props) {
  const part = excerpt(text, line, anchor)
  return <div className="branch-details" id={id} role="region" aria-label={'Branch details at line ' + line}>
    <p id={id + '-reason'}>{explanation}</p>
    {part ? <>
      <code dir="ltr">{part.source}</code>
      {part.shortened && <small>Line excerpt shortened</small>}
      <button className="action flow-source" aria-label={'Show source at line ' + line}
        onClick={() => jump(line)}>Show source · L{line}</button>
    </> : <span role="status">Source line unavailable.</span>}
  </div>
}

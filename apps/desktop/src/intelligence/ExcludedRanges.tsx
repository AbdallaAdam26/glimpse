import { useMemo } from 'react'
import { ContextDisclosure } from '../context/ContextDisclosure'
import { manifest } from '../context/preview/manifest'
import type { BlockContext } from '../editor/blockContext'
import type { ReviewedSelection } from './useExplanation'

type Props = {
  selection: ReviewedSelection
  block: BlockContext
  path: string
  text: string
  jump: (line: number) => void
}

const kinds = { documentation: 'Documentation', import: 'Import', definition: 'Local definition' }

function excluded(text: string, block: BlockContext, path: string, selection: ReviewedSelection) {
  if (block.revision !== selection.revision || !Array.isArray(block.sourceRanges) ||
      block.sourceRanges.some(range => typeof range?.kind !== 'string')) return []
  const ranges = manifest(text, block, path)
  if (!ranges) return []
  const { primary, entries } = ranges
  if (primary.from !== selection.from || primary.to !== selection.to || primary.line !== selection.line ||
      primary.source.replace(/\r\n?/g, '\n') !== selection.source) return []
  return entries.flatMap(({ kind, line }) => kind === 'block' ? [] : [{ kind: kinds[kind], line }])
}

export function ExcludedRanges({ selection, block, path, text, jump }: Props) {
  const items = useMemo(() => excluded(text, block, path, selection), [text, block, path, selection])
  if (!items.length) return null
  return <ContextDisclosure block={block} text={text} className="excluded-ranges"
    label={`Excluded same-file ranges (${items.length})`} region="Excluded same-file ranges">
    <div>Copy choices in Preview context don’t change this review.</div>
    {items.map(({ kind, line }, index) =>
      <button key={index} type="button" className="action" aria-label={`Jump to line ${line} · ${kind}`}
        onClick={() => jump(line)}>{kind} · L{line}</button>)}
  </ContextDisclosure>
}

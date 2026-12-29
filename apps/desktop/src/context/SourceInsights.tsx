import { useEffect, useLayoutEffect, useRef, type PointerEvent, type SyntheticEvent } from 'react'
import { useEvidenceButtons } from './useEvidenceButtons'
import type { BlockContext } from '../editor/blockContext'

type EvidenceRow = { text: string; line: number }

type Props = {
  local?: boolean
  imported?: boolean
  expandStrengths?: boolean
  expandTradeoffs?: boolean
  summary?: BlockContext['summary']
  insights?: BlockContext['insights']
  jump: (line: number) => void
  onEvidence?: (line: number | undefined, row?: EvidenceRow) => void
}

const labels = { behavior: 'Behavior', strength: 'Strength', tradeoff: 'Trade-off' }

function useEvidenceHandlers(evidence: Props['onEvidence']) {
  const active = useRef<HTMLButtonElement | null>(null)
  const hovered = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!evidence) return
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || !active.current?.isConnected) return
      const group = active.current.closest('.block-explanation')
      if (group && !group.querySelector('.explanation-evidence')) return
      event.preventDefault()
      event.stopPropagation()
      active.current = null
      evidence?.(undefined)
    }
    document.addEventListener('keydown', dismiss, true)
    return () => {
      active.current = null
      document.removeEventListener('keydown', dismiss, true)
    }
  }, [evidence])

  return (row: EvidenceRow) => {
    if (!evidence) return
    const show = (event: SyntheticEvent<HTMLButtonElement>) => {
      if (active.current === event.currentTarget) return
      active.current = event.currentTarget
      evidence(row.line, row)
    }
    const hide = (event: SyntheticEvent<HTMLButtonElement>) => {
      if (event.currentTarget !== active.current) return
      active.current = null
      evidence(undefined)
    }
    const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
      if (hovered.current === event.currentTarget || event.pointerType === 'touch') return
      hovered.current = event.currentTarget
      show(event)
    }
    const onPointerLeave = (event: PointerEvent<HTMLButtonElement>) => {
      hovered.current = null
      hide(event)
    }
    return { onFocus: show, onBlur: hide, onPointerMove, onPointerLeave }
  }
}

export function SourceInsights({ insights = [], summary, jump, local, imported, expandStrengths, expandTradeoffs, onEvidence }: Props) {
  const expanded = useRef<HTMLDetailsElement>(null)
  useLayoutEffect(() => {
    if (local && (expandStrengths || expandTradeoffs)) expanded.current?.scrollIntoView({ block: 'nearest' })
  }, [local, expandStrengths, expandTradeoffs])

  const handlers = useEvidenceHandlers(imported ? undefined : onEvidence)
  const peekButton = useEvidenceButtons(imported ? onEvidence : undefined)
  function link(label: string, row: EvidenceRow, kind: keyof typeof labels = 'behavior') {
    const { text, line } = row
    const activate = () => jump(line)
    const events = imported ? peekButton(line, activate) : { ...handlers(row), onClick: activate }
    return <button key={label + line + text} className="action source-link" {...events}
      aria-label={(imported ? 'Imported ' : '') + label + ' · ' + text + ' · line ' + line}>
      <span data-insight={kind}>{text}</span><small>L{line}</small>
    </button>
  }

  const onToggle = imported ? (event: SyntheticEvent<HTMLDetailsElement>) => {
    if (!event.currentTarget.open) onEvidence?.(undefined)
  } : undefined

  const sentence = summary && link(imported ? 'summary' : 'Block summary', summary)
  if (!insights.length) return sentence ?? null

  function rows(kind: keyof typeof labels) {
    return insights.filter(item => {
      if (item.kind !== kind) return false
      if (kind !== 'behavior' || !summary) return true
      if (imported && summary.text === item.text) return false
      if (summary.line !== item.line) return true
      return summary.text !== item.text && !summary.text.startsWith(item.text.slice(0, -1) + ' and otherwise ')
    }).map(item => link(labels[kind], item, kind))
  }

  const behavior = rows('behavior')
  const groupBehavior = !imported && local && summary && behavior.length >= 4
  const strengths = rows('strength')
  const tradeoffs = rows('tradeoff')

  return <div className="insights" role="group" aria-label={imported ? 'Imported source insights' : 'Source insights'}>
    {sentence}
    {imported || groupBehavior ? behavior.length > 0 && <details onToggle={onToggle}>
      <summary>Behavior{groupBehavior && ' (' + behavior.length + ')'}</summary>
      {behavior}
    </details> : behavior}
    {strengths.length > 0 && <details ref={expandStrengths ? expanded : undefined} open={expandStrengths} onToggle={onToggle}>
      <summary>Strengths</summary>
      {strengths}
    </details>}
    {tradeoffs.length > 0 && <details ref={expandTradeoffs ? expanded : undefined} open={expandTradeoffs} onToggle={onToggle}>
      <summary>Trade-offs</summary>
      {tradeoffs}
    </details>}
  </div>
}

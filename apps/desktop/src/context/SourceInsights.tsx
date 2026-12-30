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

function revealFirst(event: SyntheticEvent<HTMLElement>) {
  const summary = event.currentTarget
  const group = summary.closest('details')
  if (!group || group.open) return
  requestAnimationFrame(() => {
    if (!group.open || !group.isConnected) return
    const panel = group.closest<HTMLElement>('#context[data-short] .context-views') ??
      group.closest<HTMLElement>('#context section')
    const first = group.querySelector('.source-link')
    if (!panel || !first) return
    const bounds = panel.getBoundingClientRect()
    const top = summary.getBoundingClientRect().top - bounds.top
    const clearance = parseFloat(getComputedStyle(group).scrollMarginBottom) || 0
    const bottom = first.getBoundingClientRect().bottom + clearance - bounds.bottom
    if (top < 0) panel.scrollTop += top - 3
    else if (bottom > 0) panel.scrollTop += Math.min(top, bottom + 4)
  })
}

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
  function link(label: string, row: EvidenceRow, kind: keyof typeof labels = 'behavior', display = row.text) {
    const { text, line } = row
    const activate = () => jump(line)
    const events = imported ? peekButton(line, activate) : { ...handlers(row), onClick: activate }
    return <button key={label + line + text} className="action source-link" {...events}
      data-local-summary={local && row === summary && onEvidence ? true : undefined}
      aria-label={(imported ? 'Imported ' : '') + label + ' · ' + text + ' · line ' + line}>
      <span data-insight={kind}>{display}</span><small>L{line}</small>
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
      const clause = item.text.slice(0, -1)
      return summary.text !== item.text && !summary.text.startsWith(clause + ' and otherwise ') &&
        !(local && item.text.endsWith('.') && summary.text.startsWith(clause + ' and returns '))
    })
  }

  function behaviorLinks() {
    const lines = []
    for (let i = 0; i < behavior.length;) {
      const row = behavior[i]
      const outcome = local && /^Returns (?:true|false|null)(?= if )/.exec(row.text)?.[0]
      let end = i + 1
      while (outcome && behavior[end]?.text.startsWith(outcome + ' if ')) end++
      if (outcome && end > i + 1) {
        lines.push(<div className="shared-outcome" key={i}>
          <span aria-hidden="true" data-insight="behavior">{outcome}</span>
          {behavior.slice(i, end).map(item => link(labels.behavior, item, 'behavior', item.text.slice(outcome.length + 1)))}
        </div>)
      } else lines.push(link(labels.behavior, row))
      i = end
    }
    return lines
  }

  const behavior = rows('behavior')
  const groupBehavior = local && summary && behavior.length > 0
  const strengths = rows('strength').map(item => link(labels.strength, item, 'strength'))
  const tradeoffs = rows('tradeoff')
  const first = local && onEvidence && tradeoffs.find(row => row.text !== summary?.text)
  const risk = tradeoffs.length > 0 && <details ref={expandTradeoffs ? expanded : undefined}
    open={expandTradeoffs} onToggle={onToggle} className={first ? 'local-risk' : undefined}>
    <summary onClick={revealFirst}>
      {first ? <span>Trade-offs</span> : 'Trade-offs'}
      {first && <span className="risk-preview" data-insight="tradeoff">
        <span>{first.text}</span><small>L{first.line}</small>
      </span>}
    </summary>
    {tradeoffs.map(item => link(labels.tradeoff, item, 'tradeoff'))}
  </details>

  return <div className="insights" role="group" aria-label={imported ? 'Imported source insights' : 'Source insights'}>
    {sentence}
    {local && risk}
    {imported || groupBehavior ? behavior.length > 0 && <details onToggle={onToggle}>
      <summary onClick={revealFirst}>Behavior{groupBehavior && ' (' + behavior.length + ')'}</summary>
      {behaviorLinks()}
    </details> : behaviorLinks()}
    {strengths.length > 0 && <details ref={expandStrengths ? expanded : undefined} open={expandStrengths} onToggle={onToggle}>
      <summary onClick={revealFirst}>Strengths</summary>
      {strengths}
    </details>}
    {!local && risk}
  </div>
}

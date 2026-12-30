import { useId } from 'react'

type Props = {
  answer: 'Yes' | 'No'
  condition: string
  destination: number
  targetId: string
  taken: boolean
  trace: () => void
}

export function Route({ answer, condition, destination, targetId, taken, trace }: Props) {
  const marker = useId()
  return <div className={'flow-route ' + answer.toLowerCase()} data-taken={taken}>
    <svg aria-hidden="true">
      <defs>
        <marker id={marker} markerWidth="12" markerHeight="16" refX="6" refY="8" markerUnits="userSpaceOnUse" orient="auto">
          <path d="M2 4 L6 8 L2 12" />
        </marker>
      </defs>
      <path className="flow-curve" markerEnd={'url(#' + marker + ')'} />
      <line x1="50%" x2="50%" y2="100%" markerEnd={'url(#' + marker + ')'} />
    </svg>
    <button aria-pressed={taken} aria-describedby={targetId} aria-label={answer + ' · ' + condition + ', to line ' + destination}
      onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        trace()
      }}>{answer}</button>
  </div>
}

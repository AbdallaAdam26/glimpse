import type { ReactNode } from 'react'
import type { Lines } from '../code/highlight'
import { Icon, type IconName } from '../ui/icons'
import type { Step } from './local'
import { Prose } from './Prose'

function Stop({ kind, label, children }: { kind: IconName; label: string; children: ReactNode }) {
  return <li className="stop" data-kind={kind}>
    <span className="node"><Icon name={kind} size={14} /></span>
    <div className="said"><h3>{label}</h3>{children}</div>
  </li>
}

/** What happens, one step at a time and in order. */
export function CodeMap({ steps, text, deep, watch, jump, hover }: {
  steps: Step[]
  text: string
  deep: boolean
  watch: string[] | undefined
  jump: (line: number) => void
  hover: (lines: Lines | null) => void
}) {
  const rows = deep ? text.split(/\r\n?|\n/) : []
  if (!steps.length && !watch?.length) return null
  return <ol className="map" aria-label="How it works">
    {steps.map((step, index) => {
      if (step.kind === 'part') return <li key={index} className="part">
        <button type="button" title={'Go to line ' + step.from} onClick={() => jump(step.from)} onPointerEnter={() => hover(step)}
          onPointerLeave={() => hover(null)} onFocus={() => hover(step)} onBlur={() => hover(null)}>
          <span className="node"><Icon name="part" size={14} /></span>
          <span className="link-name">{step.text}</span><span className="link-detail">{step.label}</span>
        </button>
      </li>
      const row = rows[step.from - 1]?.trim()
      return <Stop key={index} kind={step.kind} label={step.label}>
        <button type="button" className="stop-button" title={'Go to line ' + step.from} onClick={() => jump(step.from)}
          onPointerEnter={() => hover(step)} onPointerLeave={() => hover(null)} onFocus={() => hover(step)} onBlur={() => hover(null)}>
          <Prose text={step.text} />
        </button>
        {step.exit && <p className="branch"><Icon name="into" size={13} /><span><Prose text={step.exit} /></span></p>}
        {deep && step.detail && <p className="detail"><Prose text={step.detail} /></p>}
        {row && <p className="source-row"><span>{step.from}</span><code>{row.length > 160 ? row.slice(0, 159) + '…' : row}</code></p>}
      </Stop>
    })}
    {!!watch?.length && <Stop kind="watch" label="Watch">{watch.map((item, index) => <p key={index}><Prose text={item} /></p>)}</Stop>}
  </ol>
}

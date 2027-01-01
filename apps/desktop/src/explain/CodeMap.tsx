import type { Lines } from '../code/highlight'
import { Icon } from '../ui/icons'
import type { Step } from './local'
import { Prose } from './Prose'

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
  const list = <ol className={steps[0]?.kind === 'part' ? 'parts' : 'trace'} aria-label="How it works">
    {steps.map((step, index) => {
      const lights = { onPointerEnter: () => hover(step), onPointerLeave: () => hover(null), onFocus: () => hover(step), onBlur: () => hover(null) }
      const go = { type: 'button' as const, title: 'Go to line ' + step.from, onClick: () => jump(step.from), ...lights }
      if (step.kind === 'part') return <li key={index} className="part">
        <button {...go}><Icon name="part" size={14} />
          <span className="link-name">{step.text}</span><span className="link-detail">{step.label}</span>
        </button>
      </li>
      const row = rows[step.from - 1]?.trim()
      return <li key={index}>
        <button {...go}>
          <span className="num">{index + 1}</span>
          <span className="said"><strong>{step.label}</strong>
            <span><Prose text={step.text} /></span>
            {step.exit && <span className="branch"><Prose text={step.exit} /></span>}
            {deep && step.detail && <span className="detail"><Prose text={step.detail} /></span>}
          </span>
        </button>
        {row && <p className="source-row"><span>{step.from}</span><code>{row.length > 160 ? row.slice(0, 159) + '…' : row}</code></p>}
      </li>
    })}
  </ol>
  return <div className="steps">
    {steps.length > 0 && <section className="step">{steps[0].kind !== 'part' && <h3>What happens, step by step</h3>}{list}</section>}
    {!!watch?.length && <section className="step"><h3>Worth watching</h3>{watch.map((item, index) => <p key={index} className="note"><Prose text={item} /></p>)}</section>}
  </div>
}

import type { ReactNode } from 'react'
import type { Lines } from '../code/highlight'
import { Icon, type IconName } from '../ui/icons'
import type { Connections, Link } from './connections'
import type { Step } from './local'
import { Prose } from './Prose'

const shown = 5

function Stop({ kind, label, children }: { kind: IconName; label: string; children: ReactNode }) {
  return <li className="stop" data-kind={kind}>
    <span className="node"><Icon name={kind} size={14} /></span>
    <div className="said"><h3>{label}</h3>{children}</div>
  </li>
}

function Links({ links, follow }: { links: Link[]; follow: (link: Link) => void }) {
  return <ul className="links">
    {links.slice(0, shown).map((link, index) => {
      const content = <><span className="link-name">{link.name}</span><span className="link-detail">{link.detail}</span></>
      return <li key={index}>{link.line !== undefined || link.relativePath
        ? <button type="button" onClick={() => follow(link)}
            title={[link.relativePath, link.excerpt].filter(Boolean).join('\n') || undefined}>{content}</button>
        : <span className="outside">{content}</span>}</li>
    })}
    {links.length > shown && <li className="more">and {links.length - shown} more</li>}
  </ul>
}

/** One path through the code: who uses it, what happens in order, and what it relies on. */
export function CodeMap({ steps, text, deep, watch, connections, jump, hover, follow }: {
  steps: Step[]
  text: string
  deep: boolean
  watch: string[] | undefined
  connections: Connections | null
  jump: (line: number) => void
  hover: (lines: Lines | null) => void
  follow: (link: Link) => void
}) {
  const rows = deep ? text.split(/\r\n?|\n/) : []
  const { usedBy = [], uses = [] } = connections ?? {}
  if (!steps.length && !usedBy.length && !uses.length && !watch?.length) return null
  return <ol className="map" aria-label="How it works">
    {usedBy.length > 0 && <Stop kind="used" label="Used by"><Links links={usedBy} follow={follow} /></Stop>}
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
    {uses.length > 0 && <Stop kind="uses" label="Uses"><Links links={uses} follow={follow} /></Stop>}
    {!!watch?.length && <Stop kind="watch" label="Watch">{watch.map((item, index) => <p key={index}><Prose text={item} /></p>)}</Stop>}
  </ol>
}

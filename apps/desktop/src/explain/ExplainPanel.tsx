import { Fragment, useEffect, useMemo, useRef } from 'react'
import type { Focus } from '../code/CodeView'
import type { Lines } from '../code/highlight'
import type { BlockContext } from '../editor/blockContext'
import type { OutlineItem } from '../editor/outline'
import type { Depth } from '../preferences'
import { command } from '../shortcuts'
import { Button, Segmented } from '../ui/controls'
import { Icon } from '../ui/icons'
import type { OpenDoc } from '../useDocument'
import { useAiExplanation, type AiStatus } from './ai'
import { useConnections, type Link } from './connections'
import { CodeMap } from './CodeMap'
import { explainLocally, shorten } from './local'
import { Prose } from './Prose'
import { subjectFor, type Subject } from './subject'
import './explain.css'

type Props = {
  doc: OpenDoc
  folder: string | undefined
  focus: Focus
  block: BlockContext | null
  outline: OutlineItem[]
  depth: Depth
  auto: boolean
  status: AiStatus | undefined
  onDepth: (depth: Depth) => void
  onJump: (line: number) => void
  onHover: (lines: Lines | null) => void
  onFollow: (link: Link) => void
  onConnect: () => void
  onAllow: () => void
  /** Filled in so the keyboard shortcut can ask for an explanation. */
  explain: { current: () => void }
}

const depths = [{ value: 'simple', label: 'Simple' }, { value: 'deep', label: 'In-depth' }] as const

function rangeText({ kind, from, to }: Subject) {
  if (kind === 'file') return to + (to === 1 ? ' line' : ' lines')
  return from === to ? 'Line ' + from : 'Lines ' + from + '–' + to
}

export function ExplainPanel(props: Props) {
  const { doc, folder, focus, block, outline, depth, auto, status, onDepth, onJump, onHover, onFollow, onConnect, onAllow, explain } = props
  const subject = useMemo(() => subjectFor(doc.path, doc.text, focus, block, outline), [doc.path, doc.text, focus, block, outline])
  const connections = useConnections(doc, folder, subject.block)
  const local = useMemo(() => explainLocally(subject, outline, doc.path), [subject, outline, doc.path])
  const { result, run, cancel, tooLong } = useAiExplanation({
    doc, folder, subject, connections, depth, status, auto,
  })
  const scroller = useRef<HTMLDivElement>(null)
  const ai = result.state === 'done' ? result.value : undefined
  const deep = depth === 'deep'
  const all = ai?.steps.length ? ai.steps : local.steps
  const steps = deep || ai?.steps.length || subject.kind === 'file' ? all : shorten(all)
  const ready = status?.connected && status.allowed

  useEffect(() => {
    explain.current = () => {
      if (!status?.connected) onConnect()
      else if (status.allowed) void run()
      else scroller.current?.querySelector<HTMLElement>('.ask .button')?.focus()
    }
  })

  useEffect(() => { scroller.current?.scrollTo({ top: 0 }) }, [doc.path, subject.kind, subject.title])
  // A hovered row can disappear under the pointer, which would leave its lines lit.
  useEffect(() => () => onHover(null), [subject.title, doc.id])

  return <section className="explain" aria-label="Explanation">
    <header className="explain-head">
      <Segmented label="Level of detail" value={depth} options={depths} onChange={onDepth} />
    </header>
    <div className="explain-scroll" ref={scroller}>
      <div className="explain-title">
        <h2>{subject.title.split(/(?<=_)/).map((part, index) => <Fragment key={index}>{index > 0 && <wbr />}{part}</Fragment>)}</h2>
        <p>{subject.kind === 'lines' && subject.block ? 'in ' + subject.block.name
          : subject.kind === 'lines' ? 'Selection' : rangeText(subject)}</p>
      </div>

      <div className="explain-text" aria-live="polite" aria-busy={result.state === 'loading'}>
        {(ai?.summary || local.summary) && <p className="lead"><Prose text={ai?.summary ?? local.summary} /></p>}
        {ai?.fits && <p className="fits"><Prose text={ai.fits} /></p>}
        {!ai && !local.summary && !local.steps.length && result.state !== 'loading' &&
          <p className="quiet">{ready ? 'Glimpse can’t read this language on its own yet. Ask AI to explain it.'
            : 'Glimpse reads JavaScript, TypeScript, Python and Rust on its own. Other files need AI.'}</p>}
      </div>

      {result.state === 'loading' && <p className="working" role="status">
        <Icon name="loading" size={14} /><span>Reading the code…</span>
        <button type="button" className="text-button" onClick={cancel}>Stop</button>
      </p>}
      {result.state === 'error' && <p className="failed" role="alert">
        {result.message} <button type="button" className="text-button" onClick={() => void run(true)}>Try again</button>
      </p>}

      {result.state === 'idle' && status?.connected && (!status.allowed
          ? <div className="ask">
              <p>Let {status.name} explain code in this {folder ? 'folder' : 'file'}? Glimpse sends the code you ask
                about, its file name and the lines that use it. It stops if it spots a password or key.</p>
              <Button primary onClick={onAllow}>Allow for this {folder ? 'folder' : 'file'}</Button>
            </div>
          : tooLong ? <p className="quiet">This is too long to explain at once. Highlight a smaller part.</p>
            : <Button icon="explain" title={'Explain (' + command + 'E)'} onClick={() => void run()}>
                Explain {subject.kind === 'file' ? 'this file' : subject.kind === 'block' ? subject.title.length < 24 ? subject.title : 'this' : 'these lines'}
              </Button>)}

      <CodeMap steps={steps} text={doc.text} deep={deep} watch={deep ? ai?.watch : undefined} connections={connections}
        jump={onJump} hover={onHover} follow={onFollow} />
      {steps.length < all.length && <button type="button" className="text-button more" onClick={() => onDepth('deep')}>
        Show all {all.length} steps</button>}
      {connections?.searching && <p className="quiet">Looking through the folder for what uses this…</p>}
      {connections?.partial && <p className="quiet">Some files couldn’t be checked, so more code may use this.</p>}

      {status && !status.connected && <div className="ask">
            <p>{local.steps.length ? 'Want more than the steps? Connect an AI model to explain why the code is written this way.'
              : 'Connect an AI model to have this explained in plain words.'}</p>
            <Button icon="explain" onClick={onConnect}>Connect AI</Button>
          </div>}

      <p className="source">{ai
        ? <>Written by {status?.name ?? 'AI'}. Check it against the code. <button type="button" className="text-button" onClick={() => void run(true)}>Explain again</button></>
        : local.summary || local.steps.length ? 'Read straight from your code, on this computer.' : ''}</p>
    </div>
  </section>
}

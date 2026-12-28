import { useLayoutEffect, useRef, useState } from 'react'
import type { WorkspaceFile } from '../search/search'
import { ReferenceLink } from '../reference/ReferenceLink'
import { readDefinition, relativeSource, type SymbolImport } from './peek'
import './peek.css'

type Props = {
  items: SymbolImport[]
  workspace: WorkspaceFile
  path: string
}

type Peek = {
  item: SymbolImport
  result?: Awaited<ReturnType<typeof readDefinition>>
  failed?: boolean
}

function Preview({ item, result, failed }: Peek) {
  const { relativePath, excerpt } = result ?? {}
  return <div className="peek" role="region" aria-label="Imported source" tabIndex={excerpt ? 0 : undefined}>
    <div role="status">
      {failed ? 'Couldn’t read this module in the current folder.' :
        relativePath ? <bdi>{relativePath}</bdi> : 'Reading definition…'}
      {relativePath && !excerpt && ' · No matching definition found.'}
      {excerpt && excerpt.omitted > 0 && ' · ' + excerpt.omitted + (excerpt.omitted === 1 ? ' line omitted' : ' lines omitted')}
      {excerpt?.shortened && ' · Long lines shortened'}
    </div>
    {excerpt?.rows.map((row, i) => <div className="peek-line" key={i}>
      <small>{excerpt.line + i}</small><code>{row}</code>
    </div>)}
    {excerpt && relativePath && <ReferenceLink destination={{
      kind: 'definition', relativePath, specifier: item.specifier, imported: item.imported,
    }} />}
  </div>
}

export function ImportPeek({ items, workspace, path }: Props) {
  const [peek, setPeek] = useState<Peek>()
  const selected = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const button = selected.current
    const section = button?.closest('section')
    if (button && section && section.getBoundingClientRect().bottom - button.getBoundingClientRect().bottom < 140) {
      button.scrollIntoView({ block: 'start' })
    }
  }, [peek?.item])
  const active = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => active.current?.abort(), [items, workspace.id, path])

  async function toggle(item: SymbolImport) {
    active.current?.abort()
    if (peek?.item === item) {
      setPeek(undefined)
      return
    }
    const request = new AbortController()
    active.current = request
    setPeek({ item })
    try {
      const result = await readDefinition(workspace, path, item, request.signal)
      if (!request.signal.aborted) setPeek({ item, result })
    } catch {
      if (!request.signal.aborted) setPeek({ item, failed: true })
    }
  }

  const imports = items.filter(item => relativeSource(path, item.specifier))
  if (!imports.length) return null
  return <div className="import-peek" role="group" aria-label="Peek at imported definitions">
    <div className="peek-actions">
      <span>{path.endsWith('.py') ? 'Peek · Sibling .py only' : 'Peek'}</span>
      {imports.map(item => <button key={item.local} className="action"
        ref={peek?.item === item ? selected : undefined}
        aria-expanded={peek?.item === item} aria-label={'Peek ' + item.local}
        title={item.specifier + ' · L' + item.line}
        onClick={() => toggle(item)}>{item.local}</button>)}
    </div>
    {peek && imports.includes(peek.item) && <Preview {...peek} />}
  </div>
}

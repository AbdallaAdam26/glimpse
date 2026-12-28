import { useLayoutEffect, useRef, useState } from 'react'
import type { WorkspaceFile } from '../search/search'
import { ReferenceLink } from '../reference/ReferenceLink'
import { readPanelDefinition, relativeSource, type SymbolImport } from './peek'
import './peek.css'

type Scope = {
  workspace: WorkspaceFile
  path: string
}

export function DefinitionPeek({ item, workspace, path, expected }: Scope & {
  item: SymbolImport
  expected?: string
}) {
  const [definition, setDefinition] = useState<Awaited<ReturnType<typeof readPanelDefinition>> | null>()
  const { id, relativePath: current } = workspace
  useLayoutEffect(() => {
    const request = new AbortController()
    setDefinition(undefined)
    readPanelDefinition({ id, relativePath: current }, path, item, request.signal, expected).then(
      result => { if (!request.signal.aborted) setDefinition(result) },
      () => { if (!request.signal.aborted) setDefinition(null) },
    )
    return () => request.abort()
  }, [id, current, path, item, expected])

  const { relativePath, excerpt } = definition ?? {}
  const unavailable = expected ? 'Module changed or unavailable. Reopen Dependencies to check again.'
    : 'Couldn’t read this module in the current folder.'
  return <div className="peek" role="region" aria-label="Imported source" tabIndex={excerpt ? 0 : undefined}>
    <div role="status">
      {definition === null ? unavailable : relativePath ? <bdi>{relativePath}</bdi> : 'Reading definition…'}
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

export function ImportPeek({ items, workspace, path }: Scope & { items: SymbolImport[] }) {
  const [peek, setPeek] = useState<SymbolImport>()
  const selected = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const button = selected.current
    const section = button?.closest('section')
    if (button && section && section.getBoundingClientRect().bottom - button.getBoundingClientRect().bottom < 140) {
      button.scrollIntoView({ block: 'start' })
    }
  }, [peek])

  const imports = items.filter(item => relativeSource(path, item.specifier))
  if (!imports.length) return null
  const sibling = path.endsWith('.py') || path.endsWith('.rs')
  return <div className="import-peek" role="group" aria-label="Peek at imported definitions">
    <div className="peek-actions">
      <span>{sibling ? 'Peek · Sibling ' + path.slice(-3) + ' only' : 'Peek'}</span>
      {imports.map(item => <button key={item.local} className="action"
        ref={peek === item ? selected : undefined}
        aria-expanded={peek === item} aria-label={'Peek ' + item.local}
        title={item.specifier + ' · L' + item.line}
        onClick={() => setPeek(peek === item ? undefined : item)}>{item.local}</button>)}
    </div>
    {peek && imports.includes(peek) && <DefinitionPeek item={peek} workspace={workspace} path={path} />}
  </div>
}

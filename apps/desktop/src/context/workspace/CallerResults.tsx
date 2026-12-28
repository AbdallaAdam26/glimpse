import { ReferenceLink } from '../../reference/ReferenceLink'
import { ChangedTarget, readCaller } from '../../reference/readReference'
import { useLayoutEffect, useRef, useState } from 'react'
import type { OpenCaller } from '../../search/search'
import { WorkspaceCallerMap } from './WorkspaceCallerMap'
import type { Group, Report, Site } from './scan'

type Props = {
  id: string
  path: string
  current: string
  declaration: { name: string; line: number }
  scope?: string
  report: Report
  openCaller: OpenCaller
}

function Excerpt({ preview, local, offset }: Site) {
  return <code>{preview.slice(0, offset)}<mark>{local}</mark>{preview.slice(offset + local.length)}</code>
}

export function CallerResults({ id, path, current, declaration, scope, report, openCaller }: Props) {
  const [view, setView] = useState<'list' | number>('list')
  const activate = useRef(openCaller)
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => { activate.current = openCaller }, [openCaller])
  useLayoutEffect(() => () => pending.current?.abort(), [report, id, path, current])
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const { groups, omissions } = report
  const count = groups.reduce((sum, group) => sum + group.sites.length, 0)

  function changeView(next: 'list' | number) {
    pending.current?.abort()
    pending.current = null
    setOpening(false)
    setError('')
    setView(next)
  }

  async function open(site: Site) {
    if (pending.current) return
    const request = new AbortController()
    pending.current = request
    const { signal } = request
    setOpening(true)
    setError('')
    try {
      const reviewed = await readCaller(id, path, current, site, signal)
      if (!signal.aborted && !document.querySelector('dialog[open]')) await activate.current(site, reviewed, signal)
    } catch (reason) {
      if (!signal.aborted) setError(reason instanceof ChangedTarget
        ? 'This caller no longer matches. Search again.'
        : 'Couldn’t open the caller. ' + String(reason))
    } finally {
      if (pending.current === request) {
        pending.current = null
        if (!signal.aborted) setOpening(false)
      }
    }
  }

  function renderGroup({ relativePath, sites }: Group) {
    return <div key={relativePath} role="group" aria-label={relativePath}>
      <bdi>{relativePath}</bdi>
      {sites.map(site => <div key={site.line + ':' + site.column}>
        <button className="action source-link" aria-disabled={opening} onClick={() => open(site)}
          title={'Open ' + relativePath + ', line ' + site.line + ', column ' + site.column}>
          <Excerpt {...site} /><small>L{site.line}:{site.column}</small>
        </button>
        <ReferenceLink destination={{ kind: 'caller', relativePath, local: site.local, line: site.line,
          column: site.column, specifier: site.specifier, exported: site.exported }} />
      </div>)}
    </div>
  }

  return <>
    <div role="status">
      {count ? count + (count === 1 ? ' verified call' : ' verified calls') : 'No verified calls found.'}
      {opening && ' · Checking caller…'}
      {scope && ' · ' + scope}
      {omissions.length > 0 && <div className="partial">Partial results · {omissions.join(' · ')}</div>}
    </div>
    {count > 0 && <div className="caller-views" role="radiogroup" aria-label="Workspace caller view">
      <label><input type="radio" name="caller-view" checked={view === 'list'} onChange={() => changeView('list')} />List</label>
      <label><input type="radio" name="caller-view" checked={view !== 'list'} onChange={() => changeView(-1)} />Map</label>
    </div>}
    {error && <p role="alert">{error}</p>}
    {view === 'list' ? groups.map(renderGroup) :
      <WorkspaceCallerMap groups={groups} declaration={declaration} current={current}
        selected={view} select={changeView} renderGroup={renderGroup} />}
  </>
}

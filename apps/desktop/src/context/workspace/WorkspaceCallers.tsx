import { useLayoutEffect, useRef, useState } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import type { WorkspaceFile } from '../../search/search'
import type { Report } from './scan'
import { CallerResults } from './CallerResults'
import './callers.css'

type Props = WorkspaceFile & { path: string; text: string; block: BlockContext }
type State = { pending: true } | { report: Report } | { error: string }

export function WorkspaceCallers({ id, path, relativePath, text, block, openCaller }: Props) {
  const [lookup, setLookup] = useState<{ exported: string; scan: typeof import('./scan').scan }>()
  const [state, setState] = useState<State>()
  const trigger = useRef<HTMLButtonElement>(null)
  const active = useRef<AbortController | null>(null)

  useLayoutEffect(() => {
    let current = true
    setLookup(undefined)
    setState(undefined)
    import('./scan').then(({ namedExport, scan }) => {
      if (!current) return
      const exported = namedExport(text, path, block)
      if (exported) setLookup({ exported, scan })
    }).catch(() => {
      if (current) setState({ error: 'Couldn’t check this declaration.' })
    })
    return () => {
      current = false
      active.current?.abort()
    }
  }, [id, path, relativePath, text, block])

  useLayoutEffect(() => {
    const button = trigger.current
    const section = button?.closest('section')
    if (!state || !button || !section) return
    const box = section.getBoundingClientRect()
    const top = button.getBoundingClientRect().top
    if (top >= box.top && top < box.bottom && box.bottom - top < 150) section.scrollTop += top - box.top
  }, [state])

  if (!lookup) return state && 'error' in state ? <p role="alert">{state.error}</p> : null
  const { scan, exported } = lookup

  async function toggle() {
    active.current?.abort()
    if (state) {
      setState(undefined)
      return
    }
    const request = new AbortController()
    active.current = request
    setState({ pending: true })
    try {
      const report = await scan({ id, path, relativePath }, exported, request.signal)
      if (!request.signal.aborted) setState({ report })
    } catch (reason) {
      if (!request.signal.aborted) setState({ error: 'Couldn’t search workspace callers. ' + String(reason) })
    }
  }

  const scope = path.endsWith('.rs') ? 'Sibling main.rs, lib.rs or mod.rs only'
    : path.endsWith('.py') ? 'Sibling .py files only' : undefined
  return <div className="workspace-callers">
    <button ref={trigger} className="action" aria-expanded={!!state} aria-controls="workspace-calls"
      title={scope} onClick={toggle}>
      {!state ? 'Find workspace callers' : 'pending' in state ? 'Cancel caller search' : 'Hide workspace callers'}
    </button>
    <div id="workspace-calls" role="region" aria-label="Workspace callers" hidden={!state}>
      {state && 'pending' in state && <div role="status">Checking imports on disk…{scope && ' · ' + scope}</div>}
      {state && 'error' in state && <p role="alert">{state.error}</p>}
      {state && 'report' in state && <CallerResults scope={scope} id={id} path={path} current={relativePath}
        declaration={block} report={state.report} openCaller={openCaller} />}
    </div>
  </div>
}

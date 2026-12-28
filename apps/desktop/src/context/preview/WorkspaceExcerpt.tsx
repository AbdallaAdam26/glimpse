import { useLayoutEffect, useRef, useState } from 'react'
import type { Attachment, Request, Workspace } from './attachment'
import { relativeSource, type SymbolImport } from '../peek'
import { WorkspacePicker } from '../../navigation/WorkspacePicker'
import { AttachmentRange } from './AttachmentRange'
import { ImportChooser } from './ImportChooser'
import './excerpt.css'

type Props = {
  workspace: Workspace
  imports?: SymbolImport[]
  item?: Attachment
  change: (item?: Attachment) => void
}

export function WorkspaceExcerpt({ workspace, imports, item, change }: Props) {
  const [picking, setPicking] = useState(false)
  const [request, setRequest] = useState<Request | 'import'>()
  const button = useRef<HTMLButtonElement>(null)
  const imported = useRef<HTMLButtonElement>(null)
  const restore = useRef<'manual' | 'import' | undefined>(undefined)
  const eligible = imports?.filter(entry => relativeSource(workspace.path, entry.specifier)) ?? []

  useLayoutEffect(() => {
    if (restore.current) {
      const target = restore.current === 'import' && !item ? imported : button
      target.current?.focus()
      restore.current = undefined
    }
  }, [request, item])

  function finish(next?: Attachment) {
    restore.current = request === 'import' || item?.request.specifier ? 'import' : 'manual'
    setRequest(undefined)
    change(next)
  }

  return <div className="workspace-excerpt">
    {item ? <>
      <div><bdi>{item.request.relativePath}</bdi></div>
      <span className="excerpt-hint">L{item.range.line}–{item.range.endLine} · {item.range.bytes} bytes</span>
      <button className="action" ref={button} onClick={() => finish()}>Remove excerpt</button>
    </> : request === 'import' ? <ImportChooser workspace={workspace} imports={eligible} finish={finish} />
      : request ? <AttachmentRange request={request} cancel={() => finish()} attach={finish} /> : <>
        <button className="action" ref={button} aria-haspopup="dialog" onClick={() => setPicking(true)}>Attach workspace excerpt…</button>
        {eligible.length > 0 && <button className="action" ref={imported}
          onClick={() => setRequest('import')}>Attach imported definition…</button>}
      </>}
    {picking && <WorkspacePicker title="Attach workspace excerpt" id={workspace.id} current={workspace.current} close={() => setPicking(false)}
      select={relativePath => setRequest({ id: workspace.id, path: workspace.path, relativePath })} />}
  </div>
}

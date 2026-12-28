import { useLayoutEffect, useRef, useState } from 'react'
import type { Attachment, Request, Workspace } from './attachment'
import { WorkspacePicker } from '../../navigation/WorkspacePicker'
import { AttachmentRange } from './AttachmentRange'
import './excerpt.css'

type Props = { workspace: Workspace; item?: Attachment; change: (item?: Attachment) => void }

export function WorkspaceExcerpt({ workspace, item, change }: Props) {
  const [picking, setPicking] = useState(false)
  const [request, setRequest] = useState<Request>()
  const button = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)

  useLayoutEffect(() => {
    if (restore.current) button.current?.focus()
    restore.current = false
  }, [request, item])

  function finish(next?: Attachment) {
    restore.current = true
    setRequest(undefined)
    change(next)
  }

  return <div className="workspace-excerpt">
    {item ? <>
      <div><bdi>{item.request.relativePath}</bdi></div>
      <span className="excerpt-hint">L{item.range.line}–{item.range.endLine} · {item.range.bytes} bytes</span>
      <button className="action" ref={button} onClick={() => finish()}>Remove excerpt</button>
    </> : request ? <AttachmentRange request={request} cancel={() => finish()} attach={finish} /> :
      <button className="action" ref={button} aria-haspopup="dialog" onClick={() => setPicking(true)}>Attach workspace excerpt…</button>}
    {picking && <WorkspacePicker title="Attach workspace excerpt" id={workspace.id} current={workspace.current} close={() => setPicking(false)}
      select={relativePath => setRequest({ id: workspace.id, path: workspace.path, relativePath })} />}
  </div>
}

import { useId, useLayoutEffect, useRef } from 'react'
import { maxExcerpts } from '../../editor/contextExcerpts'
import type { Attachment, Request, Workspace } from './attachment'
import { relativeSource, type SymbolImport } from '../peek'
import { WorkspacePicker } from '../../navigation/WorkspacePicker'
import { AttachmentRange } from './AttachmentRange'
import { ImportChooser } from './ImportChooser'
import './excerpt.css'

export type Choice = Request | 'picker' | 'import'
type Props = {
  workspace: Workspace
  imports?: SymbolImport[]
  items: Attachment[]
  change: (items: Attachment[]) => void
  choice?: Choice
  choose: (choice?: Choice) => void
}

export function WorkspaceExcerpt({ workspace, imports, items, change, choice, choose }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const imported = useRef<HTMLButtonElement>(null)
  const last = useRef<HTMLButtonElement>(null)
  const restore = useRef<'manual' | 'import' | 'last' | undefined>(undefined)
  const eligible = imports?.filter(entry => relativeSource(workspace.path, entry.specifier)) ?? []
  const paths = items.map(item => item.request.relativePath)

  useLayoutEffect(() => {
    if (!restore.current) return
    const target = restore.current === 'last' ? last : restore.current === 'import' ? imported : button
    target.current?.focus()
    restore.current = undefined
  }, [choice, items])

  function finish(next?: Attachment) {
    restore.current = next ? 'last' : choice === 'import' ? 'import' : 'manual'
    choose()
    if (next) change([...items, next])
  }

  function remove(item: Attachment) {
    restore.current = item.request.specifier ? 'import' : 'manual'
    change(items.filter(other => other !== item))
  }

  return <div className="workspace-excerpt">
    <div className="excerpt-hint">Workspace excerpts · {items.length} of {maxExcerpts} files</div>
    {items.map((item, i) => <div className="excerpt-row" key={item.request.relativePath}>
      <div id={id + i}><bdi>{item.request.relativePath}</bdi></div>
      <span className="excerpt-hint">L{item.range.line}–{item.range.endLine} · {item.range.bytes} bytes</span>
      <button className="action" ref={i === items.length - 1 ? last : undefined} aria-describedby={id + i}
        disabled={!!choice} onClick={() => remove(item)}>Remove excerpt</button>
    </div>)}
    {choice === 'import' ? <ImportChooser workspace={workspace} imports={eligible} paths={paths} finish={finish} />
      : typeof choice === 'object' ? <AttachmentRange request={choice} cancel={() => finish()} attach={finish} />
      : items.length < maxExcerpts && <>
        <button className="action" ref={button} aria-haspopup="dialog" onClick={() => choose('picker')}>Attach workspace excerpt…</button>
        {eligible.length > 0 && <button className="action" ref={imported}
          onClick={() => choose('import')}>Attach imported definition…</button>}
      </>}
    {choice === 'picker' && <WorkspacePicker title="Attach workspace excerpt" id={workspace.id} current={workspace.current}
      exclude={paths} close={() => choose()} select={relativePath => choose({ id: workspace.id, path: workspace.path, relativePath })} />}
  </div>
}

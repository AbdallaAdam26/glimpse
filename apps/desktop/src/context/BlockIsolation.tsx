import { useLayoutEffect, useRef, useState } from 'react'
import type { BlockContext } from '../editor/blockContext'
import { useReaderPreferences } from '../useReaderSettings'
import { IsolatedBlock } from '../editor/IsolatedBlock'
import './isolation.css'

type Snapshot = { block: BlockContext; path: string; text: string }
type Props = Snapshot & { jump: (line: number) => void }

export function BlockIsolation({ block, path, text, jump }: Props) {
  const { settings } = useReaderPreferences()
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const open = snapshot?.block === block && snapshot.path === path && snapshot.text === text
  const range = block.sourceRanges?.find(item => item.kind === 'block') ?? block
  const filename = path.split(/[\\/]/).at(-1)

  useLayoutEffect(() => {
    if (!open) {
      if (snapshot) setSnapshot(undefined)
      return
    }
    const node = dialog.current!
    node.showModal()
    node.querySelector<HTMLElement>('[aria-label="Isolated source"]')?.focus()
    return () => node.close()
  }, [open, snapshot])

  function dismiss(line?: number) {
    dialog.current?.close()
    setSnapshot(undefined)
    if (line === undefined) {
      trigger.current?.focus({ preventScroll: true })
      trigger.current?.scrollIntoView({ block: 'nearest' })
    } else jump(line)
  }

  return <>
    <button ref={trigger} className="action isolate-trigger" aria-haspopup="dialog" aria-label="Isolate block" title="Isolate block"
      onClick={() => setSnapshot({ block, path, text })}>Isolate</button>
    {open && <dialog ref={dialog} className="block-isolation" aria-label="Isolated block"
      aria-describedby="isolation-title"
      onKeyDown={event => {
        if (event.key === 'Escape') event.stopPropagation()
      }}
      onCancel={event => {
        event.preventDefault()
        const find = event.currentTarget.querySelector<HTMLButtonElement>('.cm-search [name=close]')
        if (find) find.click()
        else dismiss()
      }}>
      <div className="isolation-bar">
        <div id="isolation-title">
          <strong title={block.name} dir="auto">{block.name}</strong>
          <bdi title={filename}>{filename}</bdi>
          <span>L{range.line}{range.endLine !== range.line && '–' + range.endLine}</span>
        </div>
        <button className="action" onClick={() => dismiss()}>Close</button>
      </div>
      <IsolatedBlock display={settings.display} path={path} text={text} block={block} onJump={dismiss} />
      <div id="isolation-hint">Read-only · Press <kbd>Enter</kbd> in the code to jump to that line.</div>
    </dialog>}
  </>
}

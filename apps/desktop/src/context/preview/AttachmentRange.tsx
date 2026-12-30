import { useEffect, useState } from 'react'
import { attachmentLineCount, attachmentRange } from '../../editor/attachmentRange'
import { SourceText } from './SourceText'
import { readAttachment, type Attachment, type Request } from './attachment'

type Props = { request: Request; attach: (item: Attachment) => void; cancel: () => void }

export function AttachmentRange({ request, attach, cancel }: Props) {
  const [file, setFile] = useState<{ text: string; lines: number }>()
  const [error, setError] = useState('')
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')

  useEffect(() => {
    let active = true
    readAttachment(request).then(text => {
      if (!active) return
      const lines = attachmentLineCount(text)
      if (lines) setFile({ text, lines })
      else setError('This file has no lines to attach.')
    }, () => {
      if (active) setError('Couldn’t read this file. Choose an eligible workspace text file up to 128 KiB.')
    })
    return () => { active = false }
  }, [request])

  const range = file && first && last ? attachmentRange(file.text, Number(first), Number(last)) : null
  return <form aria-label="Workspace line range" noValidate onSubmit={event => {
    event.preventDefault()
    if (file && range) attach({ request, text: file.text, range })
  }} onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    cancel()
  }}>
    <bdi>{request.relativePath}</bdi>
    {error ? <div role="alert">{error}</div> : !file ? <div role="status">Reading file…</div> : <>
      <div className="excerpt-hint">On disk · {file.lines} {file.lines === 1 ? 'line' : 'lines'} · Inclusive range</div>
      <div className="excerpt-fields" onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest' })}>
        <label>First line<input autoFocus type="number" min="1" max={file.lines} value={first}
          onChange={event => setFirst(event.target.value)} /></label>
        <label>Last line<input type="number" min="1" max={file.lines} value={last}
          onChange={event => setLast(event.target.value)} /></label>
      </div>
      {first && last && !range && <div role="alert">Choose a nonempty range from 1 to {file.lines} in order.</div>}
      {range && <SourceText label="Excerpt preview" source={range.source} />}
      <button className="action" disabled={!range}>Include excerpt</button>
    </>}
    <button className="action" type="button" autoFocus onClick={cancel}>Cancel</button>
  </form>
}

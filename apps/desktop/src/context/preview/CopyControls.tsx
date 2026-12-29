import { useId, useMemo } from 'react'
import { contextBudget } from '../../editor/contextBudget'
import { contextLimits } from '../../readerSettings'
import { useReaderPreferences } from '../../useReaderSettings'
import type { Attachment } from './attachment'
import { CopyContext } from './CopyContext'

type Props = {
  source: string
  omitted: number
  attachments: Attachment[]
  choosing: boolean
  reviewRequired: boolean
  selectionKey: string
}

export function CopyControls({ source, omitted, attachments, choosing, reviewRequired, selectionKey }: Props) {
  const { settings, save, status } = useReaderPreferences()
  const limit = settings.contextLimitKiB
  const { bytes, limitBytes, overBytes, allowed } = useMemo(() => contextBudget(source, limit), [source, limit])
  const total = useId()
  const loading = status === 'loading'
  const disabled = choosing || reviewRequired || loading || !allowed

  return <>
    <label className="preview-limit">Copy limit
      <select value={limit} disabled={loading} aria-describedby={total} onChange={event => {
        const contextLimitKiB = contextLimits.find(size => String(size) === event.currentTarget.value)
        if (contextLimitKiB !== undefined) save({ ...settings, contextLimitKiB })
      }}>
        {contextLimits.map(size => <option key={size} value={size}>{size ? size + ' KiB' : 'No limit'}</option>)}
      </select>
    </label>
    <div id={total} className="preview-total" role="status" aria-atomic="true">
      {bytes}{limitBytes > 0 && ' / ' + limitBytes} UTF-8 bytes · {omitted} optional {omitted === 1 ? 'range' : 'ranges'} omitted
      {loading && <div>Loading copy limit…</div>}
      {!allowed && <div className="partial">{overBytes} {overBytes === 1 ? 'byte' : 'bytes'} over limit. Reduce the selection or raise the limit to copy.</div>}
      {status === 'failed' && <div className="partial">Limit applies this session only. Retry saving in Reading.</div>}
      {status === 'fallback' && <div className="partial">Couldn’t load settings. Using defaults.</div>}
    </div>
    <CopyContext key={selectionKey + ':' + limit + ':' + disabled} source={source} attachments={attachments} disabled={disabled} />
  </>
}

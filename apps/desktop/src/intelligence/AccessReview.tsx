import { useEffect, useMemo, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ContextDisclosure } from '../context/ContextDisclosure'
import type { BlockContext } from '../editor/blockContext'
import type { ReviewedSelection } from './useExplanation'
import type { WorkspaceFile } from '../search/search'
import { accessPolicy } from './accessPolicy'
import { OpenCodeGoDetails } from './OpenCodeGoDetails'
import { SourceReview } from './SourceReview'

export type AccessWorkspace = Pick<WorkspaceFile, 'id' | 'relativePath'>
type Request = AccessWorkspace & { path: string }
type Props = Request & { selection: ReviewedSelection; block: BlockContext; text: string; dirty?: boolean }

function ProviderStatus({ id, path, relativePath }: Request) {
  const [providers, setProviders] = useState<ReturnType<typeof accessPolicy>>()

  useEffect(() => {
    let cancelled = false
    async function check() {
      if (cancelled) return
      try {
        const reply = await invoke<unknown>('explanation_preflight', { id, path, relativePath })
        if (!cancelled) setProviders(accessPolicy(reply))
      } catch {
        if (!cancelled) setProviders(null)
      }
    }
    queueMicrotask(check)
    return () => { cancelled = true }
  }, [id, path, relativePath])

  return <div className="provider-policy">
    <div role="status">
      {providers === undefined ? 'Checking local policy…' : providers === null ? 'Unable to verify AI access.' : <>
        <div>Direct subscriptions in this build</div>
        <dl>{providers.map(({ name, status }) =>
          <div key={name}><dt>{name}</dt><dd>{status}</dd></div>)}</dl>
      </>}
    </div>
    {providers && <OpenCodeGoDetails />}
  </div>
}

function valid(value: string) {
  return typeof value === 'string' && !!value.trim() && !/[\p{Cc}\p{Cs}]/u.test(value)
}

function SelectionReview({ selection, block, text, dirty }: Pick<Props, 'selection' | 'block' | 'text' | 'dirty'>) {
  const warnings = selection.warnings()
  const bytes = useMemo(() => new TextEncoder().encode(selection.source).length, [selection.source])
  return <>
    <div>Local only · No source shared</div>
    <div>L{selection.line}{selection.line !== block.endLine && '–' + block.endLine} · {bytes} UTF-8 bytes (LF)</div>
    {warnings.length > 0 && <div className="selection-warning">Possible sensitive text. Provider explanations blocked.</div>}
    <ContextDisclosure block={block} text={text} className="source-review" label="Review source" region="Source review">
      <SourceReview warnings={warnings} source={selection.source} line={selection.line} endLine={block.endLine} dirty={dirty} />
    </ContextDisclosure>
  </>
}

export function AccessReview({ id, path, relativePath, block, text, dirty, selection }: Props) {
  if (!valid(id) || !valid(path) || !valid(relativePath) || /[\\:]/.test(relativePath) ||
      relativePath.split('/').some(part => !part || part === '.' || part === '..')) return null
  const file = path.replaceAll('\\', '/')
  if (file !== relativePath && !file.endsWith('/' + relativePath)) return null

  return <ContextDisclosure key={JSON.stringify([id, path, relativePath])} block={block} text={text}
    className="access-review" label="Review AI access" region="AI access">
    <SelectionReview selection={selection} block={block} text={text} dirty={dirty} />
    <ProviderStatus id={id} path={path} relativePath={relativePath} />
    <div>This check grants no permissions.</div>
  </ContextDisclosure>
}

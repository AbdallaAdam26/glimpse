import { useId, useState } from 'react'
import type { BlockContext } from '../editor/blockContext'
import { declarationSignature } from './declarationSignature'

type Props = { path: string; block: BlockContext; show: (block: BlockContext) => void }

export function Declaration({ path, block, show }: Props) {
  const id = useId()
  const [expanded, setExpanded] = useState<{ block: BlockContext; signature?: string }>()
  const open = expanded?.block === block
  const { name, kind, line, endLine } = block
  const range = line === endLine ? 'L' + line : 'L' + line + '–' + endLine
  const label = open ? 'Hide signature' : 'Show signature'

  return <>
    <div className="declaration-heading">
      <h3 aria-label={name + ' · ' + range}>
        <button className="action declaration" onClick={() => show(block)}
          aria-label={'Show ' + name + ' at line ' + line} aria-description={kind + ' · ' + range}>
          <code dir="auto">{name}</code><span>{range}</span>
        </button>
      </h3>
      {block.signature && <button className="action signature-toggle" title={label} aria-label={label}
        aria-expanded={open} aria-controls={id}
        onClick={event => {
          const root = event.currentTarget.closest<HTMLElement>('.workspace')
          setExpanded(open ? undefined : { block, signature: declarationSignature(root, path, block) })
        }}
        onKeyDown={event => {
          if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            event.stopPropagation()
            setExpanded(undefined)
          }
        }}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>}
    </div>
    <div id={id} hidden={!open} className="declaration-signature">
      {open && <code>{expanded.signature ?? block.signature + '…'}</code>}
    </div>
  </>
}

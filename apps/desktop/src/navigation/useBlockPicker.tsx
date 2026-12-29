import { useState, type RefObject } from 'react'
import type { useBlockContext } from '../useBlockContext'
import { primaryView } from './useBlockCommandCheck'
import type { BlockDigest } from '../editor/blockDigest'
import { useBufferPicker, type Jump } from './useBufferPicker'
import { Picker } from './Picker'
import { blockChoices, modes, type Mode, type Observation } from './blockChoices'
import './blockPicker.css'

type Props = { result?: BlockDigest | null; select: Jump<Observation>; close: () => void }

function BlockPicker({ result, select, close }: Props) {
  const [mode, setMode] = useState<Mode>('summary')
  const insights = result?.items.some(item => item.insights?.length)
  const available = modes.filter(({ kind }) => {
    if (kind === 'calls' || kind === 'imports') return result?.items.some(item => item[kind]?.length)
    return kind === 'summary' || insights
  })
  const choices = result ? blockChoices(result, mode, select) : []
  const filter = available.length > 1 && <div className="block-modes" role="radiogroup" aria-label="Block view"
    aria-describedby={mode === 'calls' || mode === 'imports' ? 'picker-hint' : undefined}>
    {available.map(({ kind, label }) => <label key={kind}>
      <input type="radio" name="block-view" checked={kind === mode} onChange={() => setMode(kind)} />
      <span>{label}</span>
    </label>)}
  </div>
  const hint = [
    mode === 'calls' && 'Shift+Enter to jump to the definition.',
    mode === 'imports' && 'Shift+Enter to jump to the block declaration.',
    result?.partial && 'Partial results · Some blocks or evidence may be missing.',
  ].filter(Boolean).join(' ')
  const empty = available.find(item => item.kind === mode)?.empty
  const placeholder = mode === 'calls' ? 'Search calls and summaries'
    : mode === 'imports' ? 'Search blocks and imports'
    : mode === 'summary' ? 'Search names and summaries' : 'Search names and observations'

  return <Picker title="Block summaries" filter={filter} placeholder={placeholder}
    stacked choices={choices} close={close} busy={result === undefined ? 'Reading blocks…' : undefined}
    hint={hint}
    error={result === null ? 'Block summaries unavailable. The parser check was incomplete.' : undefined}
    empty={result?.partial ? 'No matches in the available results.' : empty} />
}

export function useBlockPicker(jump: Jump, root: RefObject<HTMLElement | null>,
  follow: ReturnType<typeof useBlockContext>['follow'] | undefined, showContext: () => void) {
  const [fromContext, setFromContext] = useState(false)
  const { open, close, select, report, result } = useBufferPicker<BlockDigest, Observation>(
    (line, offset, observation) => {
      if (!fromContext) return jump(line, offset)
      const state = primaryView(root.current)?.state
      if (!state || !follow) return
      const { head } = state.selection.main
      showContext()
      follow(line, state.doc.lineAt(head).number, offset, head, observation)
    })
  return {
    browseBlocks: () => { setFromContext(false); open() },
    browseFromContext: () => { setFromContext(true); open() },
    close, onBlockDigest: report,
    picker: report && <BlockPicker result={result} select={select} close={close} />,
  }
}

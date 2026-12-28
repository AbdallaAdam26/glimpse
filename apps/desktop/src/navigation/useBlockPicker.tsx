import { useState } from 'react'
import type { BlockDigest } from '../editor/blockDigest'
import { useBufferPicker, type Jump } from './useBufferPicker'
import { Picker } from './Picker'
import './blockPicker.css'

const modes = [
  { kind: 'summary', label: 'Summaries' },
  { kind: 'strength', label: 'Strengths' },
  { kind: 'tradeoff', label: 'Trade-offs' },
] as const
type Mode = typeof modes[number]['kind']
type Props = { result?: BlockDigest | null; select: Jump; close: () => void }

function BlockPicker({ result, select, close }: Props) {
  const [mode, setMode] = useState<Mode>('summary')
  const insights = result?.items.some(item => item.insights?.length)
  const summaries = mode === 'summary'
  const choices = result?.items.flatMap(item => {
    const rows = summaries ? [{ ...item, text: item.summary }] : item.insights?.filter(row => row.kind === mode) ?? []
    return rows.map(({ text, offset, line }, index) => ({
      id: [mode, item.offset, index].join(':'),
      title: item.name,
      detail: text,
      location: 'L' + line,
      run: () => select(line, offset),
    }))
  }) ?? []

  const filter = insights && <div className="block-modes" role="radiogroup" aria-label="Block view">
    {modes.map(({ kind, label }) => <label key={kind}>
      <input type="radio" name="block-view" checked={kind === mode} onChange={() => setMode(kind)} />
      <span>{label}</span>
    </label>)}
  </div>
  const empty = summaries ? 'No functions or methods found.'
    : mode === 'strength' ? 'No strengths found.' : 'No trade-offs found.'

  return <Picker title="Block summaries" filter={filter}
    placeholder={summaries ? 'Search names and summaries' : 'Search names and observations'}
    stacked choices={choices} close={close} busy={result === undefined ? 'Reading blocks…' : undefined}
    hint={result?.partial ? 'Partial results · Some blocks or observations may be missing.' : undefined}
    error={result === null ? 'Block summaries unavailable. The parser check was incomplete.' : undefined}
    empty={result?.partial ? 'No matches in the available results.' : empty} />
}

export function useBlockPicker(jump: Jump) {
  const { open, close, select, report, result } = useBufferPicker<BlockDigest>(jump)
  return {
    browseBlocks: open, close, onBlockDigest: report,
    picker: report && <BlockPicker result={result} select={select} close={close} />,
  }
}

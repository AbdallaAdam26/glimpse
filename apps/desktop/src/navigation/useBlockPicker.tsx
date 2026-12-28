import type { BlockDigest } from '../editor/blockDigest'
import { useBufferPicker, type Jump } from './useBufferPicker'
import { Picker } from './Picker'

export function useBlockPicker(jump: Jump) {
  const { open, close, select, report, result } = useBufferPicker<BlockDigest>(jump)
  const choices = result?.items.map(({ name, summary, offset, line }) => ({
    id: String(offset),
    title: name,
    detail: summary,
    location: 'L' + line,
    run: () => select(line, offset),
  })) ?? []

  return {
    browseBlocks: open, close, onBlockDigest: report,
    picker: report && <Picker title="Block summaries" placeholder="Search names and summaries"
      stacked choices={choices} close={close} busy={result === undefined ? 'Reading blocks…' : undefined}
      hint={result?.partial ? 'Partial results · Some blocks or summaries may be missing.' : undefined}
      error={result === null ? 'Block summaries unavailable. The parser check was incomplete.' : undefined}
      empty={result?.partial ? 'No blocks in the available results.' : 'No functions or methods found.'} />,
  }
}

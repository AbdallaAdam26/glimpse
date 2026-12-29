import type { BlockDigest } from '../editor/blockDigest'
import type { Choice } from './rank'
import type { Jump } from './useBufferPicker'

export const modes = [
  { kind: 'summary', label: 'Summaries', empty: 'No functions or methods found.' },
  { kind: 'strength', label: 'Strengths', empty: 'No strengths found.' },
  { kind: 'tradeoff', label: 'Trade-offs', empty: 'No trade-offs found.' },
  { kind: 'calls', label: 'Local calls', empty: 'No local calls found.' },
] as const

export type Mode = typeof modes[number]['kind']

export function blockChoices(result: BlockDigest, mode: Mode, select: Jump): Choice[] {
  return result.items.flatMap((item): Choice[] => {
    if (mode === 'calls') {
      return item.calls?.map(({ name, line, offset, targetLine, targetOffset }, index) => ({
        id: [mode, item.offset, index].join(':'),
        title: item.name + ' → ' + name,
        detail: 'Definition L' + targetLine,
        location: 'Call L' + line,
        run: () => select(line, offset),
        onShiftEnter: () => select(targetLine, targetOffset),
      })) ?? []
    }
    const rows = mode === 'summary' ? [{ ...item, text: item.summary }] : item.insights?.filter(row => row.kind === mode) ?? []
    return rows.map(({ text, offset, line }, index) => ({
      id: [mode, item.offset, index].join(':'),
      title: item.name,
      detail: text,
      location: 'L' + line,
      run: () => select(line, offset),
    }))
  })
}

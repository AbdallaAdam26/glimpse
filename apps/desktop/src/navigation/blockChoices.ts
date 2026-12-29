import type { BlockDigest } from '../editor/blockDigest'
import type { Choice } from './rank'
import type { Jump } from './useBufferPicker'

export const modes = [
  { kind: 'summary', label: 'Summaries', empty: 'No functions or methods found.' },
  { kind: 'strength', label: 'Strengths', empty: 'No strengths found.' },
  { kind: 'tradeoff', label: 'Trade-offs', empty: 'No trade-offs found.' },
  { kind: 'calls', label: 'Local calls', empty: 'No local calls found.' },
  { kind: 'imports', label: 'Imports', empty: 'No imports found.' },
] as const

export type Observation = {
  name: string
  line: number
  offset: number
  hint: { kind: 'strength' | 'tradeoff'; text: string; line: number }
}

export type Mode = typeof modes[number]['kind']

function callDetails({ items, partial }: BlockDigest) {
  const declarations = new Map<string, number>()
  if (!partial) items.forEach(({ line, name }, index) => {
    const key = line + ':' + name
    declarations.set(key, declarations.has(key) ? -1 : index)
  })

  return (name: string, line: number, offset?: number) => {
    const label = 'Definition L' + line
    const index = declarations.get(line + ':' + name)
    if (index === undefined || index < 0) return label
    const target = items[index]
    const next = items[index + 1]
    if (offset !== undefined && (!Number.isSafeInteger(offset) || offset < target.offset ||
        (next && offset >= next.offset))) return label
    return target.summary ? label + ' · ' + target.summary : label
  }
}

export function blockChoices(result: BlockDigest, mode: Mode, select: Jump<Observation>): Choice[] {
  const callDetail = mode === 'calls' && callDetails(result)
  return result.items.flatMap((item): Choice[] => {
    if (mode === 'imports') {
      return item.imports?.map(({ specifier, imported, local, line }, index) => ({
        id: [mode, item.offset, index].join(':'),
        title: item.name + ' → ' + (imported === local ? local : imported + ' as ' + local),
        detail: specifier + ' · Block L' + item.line,
        location: 'Import L' + line,
        run: () => select(line),
        onShiftEnter: () => select(item.line, item.offset),
      })) ?? []
    }
    if (callDetail) {
      return item.calls?.map(({ name, line, offset, targetLine, targetOffset }, index) => ({
        id: [mode, item.offset, index].join(':'),
        title: item.name + ' → ' + name,
        detail: callDetail(name, targetLine, targetOffset),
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
      run: () => select(line, offset, !result.partial && text && (mode === 'strength' || mode === 'tradeoff')
        ? { name: item.name, line: item.line, offset: item.offset, hint: { kind: mode, text, line } }
        : undefined),
    }))
  })
}

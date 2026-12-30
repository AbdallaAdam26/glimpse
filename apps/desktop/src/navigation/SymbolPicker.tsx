import { outlineTarget, type OutlineItem } from '../editor/outline'
import { scopedSymbols } from './symbolScopes'
import { Picker } from './Picker'
import type { Choice } from './rank'

type Props = {
  items?: OutlineItem[]
  jump: (line: number, offset?: number) => void
  close: () => void
}

function symbols(items: OutlineItem[], jump: Props['jump']): Choice[] {
  return scopedSymbols(items).map(({ item, scope }, index) => {
    const { name, kind, line } = item
    const { range, offset } = outlineTarget(items, index)
    const detail = [kind, ...scope].join(' · ')
    return {
      id: String(index), title: name, detail,
      keywords: [...scope, name].join('.'),
      location: 'L' + range,
      run: () => jump(line, offset),
    }
  })
}

export function SymbolPicker({ items, jump, close }: Props) {
  return <Picker title="Go to Symbol" placeholder="Search symbols in this file" close={close}
    closeOnSelect choices={symbols(items ?? [], jump)} empty="No symbols found"
    busy={items ? undefined : 'Reading symbols…'} />
}

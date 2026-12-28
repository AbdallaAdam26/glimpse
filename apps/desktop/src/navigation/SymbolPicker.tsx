import type { OutlineItem } from '../editor/outline'
import { scopedSymbols } from './symbolScopes'
import { Picker } from './Picker'
import type { Choice } from './rank'

type Props = {
  items?: OutlineItem[]
  jump: (line: number) => void
  close: () => void
}

function symbols(items: OutlineItem[], jump: Props['jump']): Choice[] {
  return scopedSymbols(items).map(({ item, scope }, index) => {
    const { name, kind, line, endLine } = item
    const detail = [kind, ...scope].join(' · ')
    return {
      id: String(index), title: name, detail,
      keywords: [...scope, name].join('.'),
      location: 'L' + line + (endLine > line ? '–' + endLine : ''),
      run: () => jump(line),
    }
  })
}

export function SymbolPicker({ items, jump, close }: Props) {
  return <Picker title="Go to Symbol" placeholder="Search symbols in this file" close={close}
    closeOnSelect choices={symbols(items ?? [], jump)} empty="No symbols found"
    busy={items ? undefined : 'Reading symbols…'} />
}

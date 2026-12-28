import type { OutlineItem } from '../editor/outline'
import { Picker } from './Picker'
import type { Choice } from './rank'

type Props = {
  items?: OutlineItem[]
  jump: (line: number) => void
  close: () => void
}

function symbols(items: OutlineItem[], jump: Props['jump']): Choice[] {
  const parents: OutlineItem[] = []
  return items.map((item, index) => {
    const { name, kind, line, endLine } = item
    while (parents.length && parents.at(-1)!.endLine <= endLine) parents.pop()
    const scope = parents.map(parent => parent.name)
    const detail = [kind, ...scope].join(' · ')
    if (endLine > line) parents.push(item)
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

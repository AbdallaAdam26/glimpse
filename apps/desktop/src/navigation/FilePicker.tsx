import { useState, type ComponentProps } from 'react'
import { ranked, type Choice } from './rank'
import type { FileSteps } from './useFileHistory'
import { Picker } from './Picker'

type Props = Omit<ComponentProps<typeof Picker>, 'choices' | 'closeOnSelect' | 'rank'> & {
  history?: FileSteps['history']
  files?: string[]
  open: (path: string) => Promise<boolean>
}

export function FilePicker({ files, open, history, ...props }: Props) {
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')

  async function select(path: string, activate = open) {
    setOpening(true)
    setError('')
    try {
      if (await activate(path)) props.close()
    } catch (reason) {
      setError('Couldn’t open file. ' + String(reason))
    } finally {
      setOpening(false)
    }
  }

  const choices = files?.map(path => {
    const split = path.lastIndexOf('/') + 1
    return { title: path.slice(split), detail: path.slice(0, split), path, run: () => select(path) }
  }) ?? []

  function rank(items: Choice[], query: string) {
    if (query || !history?.prior.length) return ranked(items, query)
    const remaining = new Map(items.map(item => [item.path, item]))
    const previous: Choice[] = []
    for (const path of history.prior) {
      const item = remaining.get(path)
      if (!item) continue
      previous.push({ ...item, run: () => select(path, history.open) })
      remaining.delete(path)
      if (previous.length === 5) break
    }
    return previous.concat([...remaining.values()])
  }

  return <Picker {...props} choices={choices} rank={rank} locked={opening || props.locked}
    onNavigate={() => setError('')} busy={opening ? 'Opening…' : props.busy} error={error || props.error} />
}

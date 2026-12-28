import { useState, type ComponentProps } from 'react'
import { Picker } from './Picker'

type Props = Omit<ComponentProps<typeof Picker>, 'choices' | 'closeOnSelect'> & {
  files?: string[]
  open: (path: string) => Promise<boolean>
}

export function FilePicker({ files, open, ...props }: Props) {
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')

  async function select(path: string) {
    setOpening(true)
    setError('')
    try {
      if (await open(path)) props.close()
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

  return <Picker {...props} choices={choices} locked={opening || props.locked}
    busy={opening ? 'Opening…' : props.busy} error={error || props.error} />
}

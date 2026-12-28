import { useEffect, useState } from 'react'
import { workspaceScan } from '../folders/workspaceScan'
import { Picker } from './Picker'

type Listing = { files: string[]; truncated: boolean }
type Props = {
  title: string
  id: string
  current: string
  exclude?: string[]
  close: () => void
  select: (path: string) => void
}

export function WorkspacePicker({ title, id, current, exclude, close, select }: Props) {
  const [listing, setListing] = useState<Listing>()
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    workspaceScan<Listing>('workspace_files', { id }, () => active).then(result => {
      if (active) setListing(result)
    }, () => {
      if (active) setError('Couldn’t list workspace files. Close the picker and try again.')
    })
    return () => { active = false }
  }, [id])

  const choices = listing?.files.filter(path => path !== current && !exclude?.includes(path)).map(path => {
    const start = path.lastIndexOf('/') + 1
    return { path, title: path.slice(start), detail: path.slice(0, start), run: () => select(path) }
  }) ?? []

  return <div onKeyDown={event => event.stopPropagation()}>
    <Picker title={title} placeholder="Search workspace files" choices={choices}
      closeOnSelect close={close} truncated={listing?.truncated} error={error}
      busy={!listing && !error ? 'Listing files…' : undefined} empty="No other files found" />
  </div>
}

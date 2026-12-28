import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Picker } from '../../navigation/Picker'
import type { Workspace } from './attachment'

type Listing = { files: string[]; truncated: boolean }
type Props = { workspace: Workspace; close: () => void; select: (path: string) => void }

export function AttachmentPicker({ workspace: { id, current }, close, select }: Props) {
  const [listing, setListing] = useState<Listing>()
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    invoke<Listing>('workspace_files', { id }).then(result => {
      if (active) setListing(result)
    }, () => {
      if (active) setError('Couldn’t list workspace files. Close the picker and try again.')
    })
    return () => { active = false }
  }, [id])

  const choices = listing?.files.filter(path => path !== current).map(path => {
    const start = path.lastIndexOf('/') + 1
    return { path, title: path.slice(start), detail: path.slice(0, start), run: () => select(path) }
  }) ?? []

  return <div onKeyDown={event => event.stopPropagation()}>
    <Picker title="Attach workspace excerpt" placeholder="Search workspace files" choices={choices}
      closeOnSelect close={close} truncated={listing?.truncated} error={error}
      busy={!listing && !error ? 'Listing files…' : undefined} empty="No other files found" />
  </div>
}

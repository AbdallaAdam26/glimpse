import { useEffect, useMemo, useState } from 'react'
import { relatedTests } from '../editor/relatedTests'
import { workspaceScan } from '../folders/workspaceScan'
import { pickFolder, type Location } from '../folders/pickFolder'
import { Picker } from './Picker'

type Listing = { files: string[]; truncated: boolean }
type Props = {
  relatedTo?: string
  location?: Location
  navigate: (location: Location) => void
  openFile: (id: string, relativePath: string) => Promise<boolean>
  close: () => void
}

export function QuickOpen({ relatedTo, location, navigate, openFile, close }: Props) {
  const [loaded, setLoaded] = useState<{ id: string; listing: Listing }>()
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const id = location?.id
  const listing = loaded && loaded.id === id ? loaded.listing : undefined

  useEffect(() => {
    let active = true
    async function load() {
      try {
        if (!id) {
          const root = await pickFolder()
          if (!active) return
          if (root) navigate(root)
          else close()
          return
        }
        const result = await workspaceScan<Listing>('workspace_files', { id }, () => active)
        if (!active) return
        const files = relatedTo ? relatedTests(relatedTo, result.files) : result.files
        setLoaded({ id, listing: { ...result, files } })
      } catch (reason) {
        if (active) setError((id ? 'Couldn’t list files. ' : 'Couldn’t choose folder. ') + String(reason))
      }
    }
    void load()
    return () => { active = false }
  }, [id, relatedTo])

  const choices = useMemo(() => {
    async function select(path: string) {
      if (!id) return
      setOpening(true)
      setError('')
      try {
        if (await openFile(id, path)) close()
      } catch (reason) {
        setError('Couldn’t open file. ' + String(reason))
      } finally {
        setOpening(false)
      }
    }
    return listing?.files.map(path => {
      const split = path.lastIndexOf('/')
      return { title: path.slice(split + 1), detail: path.slice(0, split + 1), path, run: () => select(path) }
    }) ?? []
  }, [id, listing, openFile, close])

  const choosing = !id && !error
  const busy = opening ? 'Opening…' : choosing ? 'Choosing folder…' : !listing && !error ? 'Listing files…' : undefined
  return <Picker title={relatedTo ? 'Related tests or source' : 'Quick Open'}
    placeholder={relatedTo ? 'Filter filename suggestions' : 'Search workspace files'}
    empty={relatedTo ? 'No related filenames found' : undefined} choices={choices} close={close}
    locked={opening || choosing} busy={busy} error={error} truncated={listing?.truncated} />
}

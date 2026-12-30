import { useEffect, useMemo, useState } from 'react'
import { relatedTests } from '../editor/relatedTests'
import { workspaceScan } from '../folders/workspaceScan'
import { pickFolder, type Location } from '../folders/pickFolder'
import type { FileSteps } from './useFileHistory'
import { FilePicker } from './FilePicker'
import { folderLabels } from './folderLabels'
import './quickOpen.css'

function folderLabel(folder: string, abbreviated?: string) {
  if (abbreviated) return <small className="quick-branch"><bdi>{abbreviated}</bdi></small>
  const root = folder.indexOf('/') + 1
  if (root === folder.length) return <small dir="rtl"><bdi>{folder}</bdi></small>
  return <small className="quick-folder">
    <bdi>{folder.slice(0, root)}</bdi>
    <span dir="rtl"><bdi>{folder.slice(root)}</bdi></span>
  </small>
}

type Listing = { files: string[]; truncated: boolean }
type Props = {
  history?: FileSteps['history']
  relatedTo?: string
  location?: Location
  navigate: (location: Location) => void
  openFile: (id: string, relativePath: string) => Promise<boolean>
  close: () => void
}

export function QuickOpen({ history, relatedTo, location, navigate, openFile, close }: Props) {
  const [loaded, setLoaded] = useState<{ id: string; listing: Listing }>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [changing, setChanging] = useState(false)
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
        const files = relatedTo ? relatedTests(relatedTo, result.files) : [...new Set(result.files)]
        setLoaded({ id, listing: { ...result, files } })
      } catch (reason) {
        if (active) setError((id ? 'Couldn’t list files. ' : 'Couldn’t choose folder. ') + String(reason))
      }
    }
    void load()
    return () => { active = false }
  }, [id, relatedTo, attempt])

  async function changeFolder() {
    setChanging(true)
    try {
      const root = await pickFolder()
      if (root) {
        setError('')
        navigate(root)
      }
    } catch (reason) {
      setError('Couldn’t choose folder. ' + String(reason))
    } finally {
      setChanging(false)
    }
  }

  function retry() {
    setError('')
    setAttempt(value => value + 1)
  }

  const labels = useMemo(() => folderLabels(listing?.files ?? []), [listing])
  const choosing = changing || (!id && !error)
  const busy = choosing ? 'Choosing folder…' : !listing && !error ? 'Listing files…' : undefined
  return <FilePicker history={history} title={relatedTo ? 'Related tests or source' : 'Quick Open'}
    renderFolder={relatedTo ? undefined : (folder, path) => folderLabel(folder, labels.get(path))}
    placeholder={relatedTo ? 'Filter filename suggestions' : 'Search workspace files'}
    empty={relatedTo ? 'No related filenames found' : undefined} files={listing?.files} close={close}
    open={async path => id ? openFile(id, path) : false}
    recovery={error && !changing && <div className="quick-recovery">
      <button autoFocus onClick={retry}>Retry</button>
      {id && !relatedTo && <button onClick={changeFolder}>Change folder…</button>}
    </div>}
    locked={choosing} busy={busy} error={error} truncated={listing?.truncated} />
}

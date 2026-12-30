import { optionModifier } from '../shortcuts'
import { BrowserIcon } from './BrowserIcon'
import { useLayoutEffect, useRef, useState } from 'react'
import { pickFolder, type Location } from './pickFolder'
import { Directory, type Entry } from './Directory'

type Props = {
  location?: Location
  managePins?: () => void
  navigate: (location: Location) => void
  openFile: (id: string, relativePath: string) => Promise<boolean>
  close: () => void
}

export function FolderBrowser({ location, managePins, navigate, openFile, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const refreshButton = useRef<HTMLButtonElement>(null)
  const restore = useRef<HTMLElement | null>(null)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const trail = location?.trail ?? []
  const current = trail.at(-1)

  useLayoutEffect(() => {
    if (!pending) {
      restore.current?.focus()
      restore.current = null
    }
  }, [pending])

  function dismiss() {
    dialog.current?.close()
    close()
  }

  async function choose() {
    setError('')
    setPending('Choosing folder…')
    try {
      const root = await pickFolder()
      if (root) navigate(root)
      else if (!location) dismiss()
    } catch (reason) {
      setError(`Couldn’t choose a folder. ${reason}`)
    } finally {
      setPending('')
    }
  }

  useLayoutEffect(() => {
    dialog.current!.showModal()
    if (!location) void choose()
  }, [])

  function ancestor(depth: number) {
    if (!location || depth < 1 || depth >= trail.length) return
    setError('')
    navigate({ id: location.id, trail: trail.slice(0, depth) })
  }

  async function activate(entry: Entry) {
    if (!location || pending) return
    setError('')
    if (entry.directory) {
      navigate({ id: location.id, trail: [...trail, entry] })
      return
    }
    restore.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setPending(`Opening ${entry.name}…`)
    try {
      if (await openFile(location.id, entry.relativePath)) dismiss()
    } catch (reason) {
      setError(`Couldn’t open ${entry.name}. ${reason}`)
    } finally {
      setPending('')
    }
  }

  return <dialog ref={dialog} className="folders" aria-labelledby="folders-title"
    onCancel={event => {
      event.preventDefault()
      if (!pending) dismiss()
    }}
    onKeyDown={event => {
      if (!pending && event.altKey && event.key === 'ArrowUp') {
        event.preventDefault()
        ancestor(trail.length - 1)
      }
    }}>
    <header>
      <h2 id="folders-title">Browse folder</h2>
      {managePins && <button className="action folder-pins" disabled={!!pending} aria-haspopup="dialog"
        aria-label="Manage workspace pins" onClick={managePins}><BrowserIcon icon="pin" />Pins</button>}
      <button className="action" disabled={!!pending} onClick={choose}>
        {location ? 'Change folder…' : 'Choose folder…'}
      </button>
      <button className="action" disabled={!!pending} onClick={dismiss} aria-label="Close" title="Close"><BrowserIcon icon="close" /></button>
    </header>
    {error && <p role="alert">{error}</p>}
    {pending && <p role="status">{pending}</p>}
    {location && current && <div className="folder-content" inert={!!pending}>
      <nav aria-label="Folder path">
        <button className="action" disabled={trail.length < 2} aria-keyshortcuts="Alt+ArrowUp"
          onClick={() => ancestor(trail.length - 1)} title={'Back · ' + optionModifier + '↑'}><BrowserIcon icon="back" />Back</button>
        <div className="breadcrumbs" key={current.relativePath}
          ref={node => { if (node) node.scrollLeft = node.scrollWidth }}>
          {trail.map(({ name, relativePath }, index) =>
            <button className="action" key={relativePath} title={name} aria-label={name}
              aria-current={index === trail.length - 1 ? 'location' : undefined}
              disabled={index === trail.length - 1} onClick={() => ancestor(index + 1)}>
              <BrowserIcon icon={index ? 'next' : 'folder'} /><bdi>{name}</bdi>
            </button>
          )}
        </div>
        <button ref={refreshButton} className="action" onClick={() => { setError(''); setRefresh(value => value + 1) }} aria-label="Refresh" title="Refresh"><BrowserIcon icon="refresh" /></button>
      </nav>
      <Directory dismiss={dismiss} refreshButton={refreshButton} key={JSON.stringify([location.id, current.relativePath, refresh])}
        id={location.id} relativePath={current.relativePath} activate={activate}
        back={() => ancestor(trail.length - 1)} />
    </div>}
  </dialog>
}

import { useState } from 'react'
import { exportProfile, importProfile, type Profile } from './profileStore'

export function useProfileFiles() {
  const [pending, setPending] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Profile>()
  const [input, rename] = useState('')

  async function choose(trigger: HTMLButtonElement, selected?: Profile) {
    if (pending) return
    setPending(selected ? 'Exporting profile…' : 'Opening profile…')
    setMessage('')
    setError('')
    try {
      if (selected) {
        const saved = await exportProfile(selected)
        setMessage(saved ? 'Exported “' + selected.name + '”.' : 'Export canceled.')
      } else {
        const profile = await importProfile()
        if (profile) {
          rename(profile.name)
          setPreview(profile)
        } else setMessage('Import canceled.')
      }
    } catch {
      setError(selected ? 'Couldn’t export. Choose a new .json file in a writable folder.'
        : 'Couldn’t import. Choose a valid version 1 reading profile (.json, up to 4 KiB).')
    } finally {
      setPending('')
      requestAnimationFrame(() => {
        if (!trigger.isConnected) return
        trigger.focus({ preventScroll: true })
        trigger.closest('footer')?.scrollIntoView({ block: 'nearest' })
      })
    }
  }

  function dismiss(added?: string) {
    setPreview(undefined)
    setMessage(added ? 'Added “' + added + '”. Reading settings are unchanged.' : '')
  }

  return { pending, message, error, preview, input, rename, choose, dismiss }
}

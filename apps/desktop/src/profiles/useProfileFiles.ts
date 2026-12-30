import { useLayoutEffect, useRef, useState } from 'react'
import { exportProfile, importProfile, type Profile } from './profileStore'

export function useProfileFiles() {
  const [pending, setPending] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Profile>()
  const [input, rename] = useState('')

  const trigger = useRef<HTMLButtonElement | null>(null)

  useLayoutEffect(() => {
    const button = trigger.current
    if (pending || !button) return
    trigger.current = null
    if (!button.isConnected) return
    button.focus({ preventScroll: true })
    button.closest('footer')?.scrollIntoView({ block: 'nearest' })
  }, [pending, preview, error, message])

  async function choose(button: HTMLButtonElement, selected?: Profile) {
    if (trigger.current || button.disabled) return
    trigger.current = button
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
    }
  }

  function dismiss(added?: string) {
    setPreview(undefined)
    setMessage(added ? 'Added “' + added + '”. Reading settings are unchanged.' : '')
  }

  return { pending, message, error, preview, input, rename, choose, dismiss }
}

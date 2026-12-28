import { useLayoutEffect, useRef, useState } from 'react'
import { loadPins, savePins, type Pin, type Snapshot } from './pinSnapshot'

export type Operation = 'save' | 'restore' | 'forget'

export function usePinSnapshot(id: string, restore: (pins: Pin[]) => void) {
  const active = useRef(false)
  const [saved, setSaved] = useState<Snapshot>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function reload() {
    setMessage('')
    setError('')
    setSaved(undefined)
    void loadPins(id).then(value => {
      if (active.current) setSaved(value)
    }, reason => {
      if (active.current) setError('Couldn’t load saved pins. ' + String(reason))
    })
  }

  useLayoutEffect(() => {
    active.current = true
    reload()
    return () => { active.current = false }
  }, [id])

  async function run(action: Operation, session: Pin[]) {
    if (busy || !saved || error) return
    setBusy(true)
    setMessage('')
    try {
      if (action === 'restore') {
        const current = await loadPins(id)
        if (!active.current) return
        if (current.revision !== saved.revision || JSON.stringify(current.pins) !== JSON.stringify(saved.pins)) {
          setSaved(current)
          setMessage('Saved pins changed. Review the updated preview before restoring.')
        } else {
          restore(current.pins)
          setMessage('Session pins restored. No files opened.')
        }
      } else {
        const pins = action === 'forget' ? [] : session
        const next = await savePins(id, saved.revision, pins)
        if (!active.current) return
        setSaved(next)
        const omitted = pins.length - next.pins.length
        setMessage(action === 'forget' ? 'Saved pins forgotten. Session pins unchanged.'
          : omitted ? 'Pins saved · ' + next.pins.length + '. Skipped ' + omitted + ' unavailable ' + (omitted === 1 ? 'file.' : 'files.')
          : 'Workspace pins saved.')
      }
    } catch (reason) {
      if (active.current) {
        setSaved(undefined)
        setError('Couldn’t ' + action + ' pins. ' + String(reason) + ' Reload and review before retrying.')
      }
    } finally {
      if (active.current) setBusy(false)
    }
  }

  return { saved, busy, error, message, run, reload }
}

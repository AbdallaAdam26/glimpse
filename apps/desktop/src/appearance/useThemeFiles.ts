import { useLayoutEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { valid, type Settings } from './palette'

type Action = 'import' | 'export'
type Notice = { draft: Settings; message: string; failed?: boolean }

export function useThemeFiles(current: Settings, preview: (next: Settings) => void) {
  const [pending, setPending] = useState<Action>()
  const [notice, setNotice] = useState<Notice>()
  const trigger = useRef<HTMLButtonElement | null>(null)

  useLayoutEffect(() => {
    if (!pending && trigger.current) {
      trigger.current.focus()
      trigger.current = null
    }
  }, [pending, notice])

  async function run(action: Action, button: HTMLButtonElement) {
    if (trigger.current || button.disabled) return
    trigger.current = button
    setPending(action)
    setNotice(undefined)
    try {
      if (action === 'import') {
        const next = await invoke<unknown>('import_appearance')
        if (next === null) return setNotice({ draft: current, message: 'Import canceled.' })
        if (!valid(next)) throw Error('Invalid Glimpse theme.')
        preview(next)
        setNotice({ draft: next, message: 'Previewing imported theme. Choose Apply to save it.' })
      } else {
        const written = await invoke<unknown>('export_appearance', { appearance: current })
        if (typeof written !== 'boolean') throw Error('Unexpected export response.')
        setNotice({ draft: current, message: written ? 'Theme exported.' : 'Export canceled.' })
      }
    } catch (reason) {
      setNotice({ draft: current, failed: true, message: 'Couldn’t ' + action + ' theme. ' + String(reason) })
    } finally {
      setPending(undefined)
    }
  }

  return { pending, run, clear: () => setNotice(undefined), notice: notice?.draft === current ? notice : undefined }
}

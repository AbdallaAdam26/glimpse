import { useLayoutEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { mergeVSCodeTheme } from './vscodeTheme'
import { valid, type Settings, type Theme } from './palette'

type Action = 'import' | 'export' | 'vscode'
type Notice = { draft: Settings; message: string; failed?: boolean }

export function useThemeFiles(current: Settings, theme: Theme, preview: (next: Settings) => void) {
  const [pending, setPending] = useState<Action>()
  const [notice, setNotice] = useState<Notice>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const activeTheme = useRef(theme)

  useLayoutEffect(() => {
    activeTheme.current = theme
    if (!pending && trigger.current) {
      trigger.current.focus()
      trigger.current = null
    }
  }, [pending, notice, theme])

  async function run(action: Action, button: HTMLButtonElement) {
    if (trigger.current || button.disabled) return
    trigger.current = button
    setPending(action)
    setNotice(undefined)
    try {
      if (action !== 'export') {
        const next = await invoke<unknown>(action === 'vscode' ? 'import_vscode_theme' : 'import_appearance')
        if (next === null) return setNotice({ draft: current, message: 'Import canceled.' })
        if (action === 'vscode') {
          if (theme !== activeTheme.current) throw Error('The preview palette changed. Import again to retry.')
          const result = mergeVSCodeTheme(current, theme, next)
          if (result.draft !== current) preview(result.draft)
          return setNotice(result)
        }
        if (!valid(next)) throw Error('Invalid Glimpse theme.')
        preview(next)
        setNotice({ draft: next, message: 'Previewing imported theme. Choose Apply to save it.' })
      } else {
        const written = await invoke<unknown>('export_appearance', { appearance: current })
        if (typeof written !== 'boolean') throw Error('Unexpected export response.')
        setNotice({ draft: current, message: written ? 'Theme exported.' : 'Export canceled.' })
      }
    } catch (reason) {
      const label = action === 'vscode' ? 'import VS Code' : action
      setNotice({ draft: current, failed: true, message: 'Couldn’t ' + label + ' theme. ' + String(reason) })
    } finally {
      setPending(undefined)
    }
  }

  return { pending, run, clear: () => setNotice(undefined), notice: notice?.draft === current ? notice : undefined }
}

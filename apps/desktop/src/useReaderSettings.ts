import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { applyTypography } from './typography'
import { defaults, readSettings, storedSettings, type Settings } from './readerSettings'

export function useReaderSettings() {
  const [fileOverride, setFileSummaries] = useState<boolean>()
  const [localOnly, setLocalOnly] = useState(false)
  const [settings, setSettings] = useState(defaults)
  const fileSummaries = fileOverride ?? (settings.blockSummaries && settings.summaryPlacement === 'file')
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback' | 'saving' | 'failed'>(isTauri() ? 'loading' : 'ready')
  const strength = useRef<'subtle' | 'medium'>('subtle')
  const writes = useRef<Promise<void> | null>(null)

  const { fontFamily, lineSpacing, ligatures, explanationSize } = settings
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--glimpse-explanation-size', explanationSize + 'px')
  }, [explanationSize])

  useLayoutEffect(() => {
    applyTypography({ fontFamily, lineSpacing, ligatures })
  }, [fontFamily, lineSpacing, ligatures])

  useEffect(() => {
    if (!isTauri()) return
    async function load() {
      try {
        const result = await invoke<unknown>('load_reader_settings')
        if (writes.current) return
        const loaded = readSettings(result)
        if (loaded) setSettings(loaded)
        setStatus(loaded ? 'ready' : 'fallback')
      } catch {
        if (!writes.current) setStatus('fallback')
      }
    }
    void load()
  }, [])

  function save(next: Settings) {
    if (next === defaults) strength.current = 'subtle'
    else if (settings.focusDimming !== 'off') strength.current = settings.focusDimming
    setSettings(next)
    setStatus('saving')
    const write = Promise.resolve(writes.current)
      .then(() => invoke<void>('save_reader_settings', { settings: storedSettings(next) }))
      .then(
        () => { if (writes.current === write) setStatus('ready') },
        () => { if (writes.current === write) setStatus('failed') },
      )
    writes.current = write
  }

  function toggleFocus() {
    save({ ...settings, focusDimming: settings.focusDimming === 'off' ? strength.current : 'off' })
  }

  return { settings, status, save, fileSummaries, setFileSummaries, localOnly, setLocalOnly, focus: { mode: settings.focusDimming, toggle: toggleFocus } }
}

export const ReaderPreferences = createContext<(ReturnType<typeof useReaderSettings> & { sample?: boolean }) | null>(null)

export function useReaderPreferences() {
  const reader = useContext(ReaderPreferences)
  if (!reader) throw new Error('Reader preferences unavailable')
  return { ...reader, explainStyle: reader.settings.explainStyle }
}

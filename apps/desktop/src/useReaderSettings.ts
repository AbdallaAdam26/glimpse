import { useEffect, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import type { Level } from './editor/reading'

type Settings = { defaultLevel: Level; fontSize: number }

export const defaults: Settings = { defaultLevel: 3, fontSize: 14 }
export const sizes = Array.from({ length: 13 }, (_, index) => index + 12)

function valid(value: unknown): value is Settings {
  return !!value && typeof value === 'object' && Object.keys(value).length === 2
    && 'defaultLevel' in value && typeof value.defaultLevel === 'number'
    && [1, 2, 3, 4].includes(value.defaultLevel)
    && 'fontSize' in value && typeof value.fontSize === 'number' && sizes.includes(value.fontSize)
}

export function useReaderSettings() {
  const [settings, setSettings] = useState(defaults)
  const [status, setStatus] = useState<'ready' | 'fallback' | 'saving' | 'failed'>('ready')
  const writes = useRef<Promise<void> | null>(null)

  useEffect(() => {
    if (!isTauri()) return
    async function load() {
      try {
        const result = await invoke<unknown>('load_reader_settings')
        if (writes.current) return
        if (valid(result)) setSettings(result)
        else setStatus('fallback')
      } catch {
        if (!writes.current) setStatus('fallback')
      }
    }
    void load()
  }, [])

  function save(next: Settings) {
    setSettings(next)
    setStatus('saving')
    const write = Promise.resolve(writes.current)
      .then(() => invoke<void>('save_reader_settings', { settings: next }))
      .then(
        () => { if (writes.current === write) setStatus('ready') },
        () => { if (writes.current === write) setStatus('failed') },
      )
    writes.current = write
  }

  return { settings, status, save }
}

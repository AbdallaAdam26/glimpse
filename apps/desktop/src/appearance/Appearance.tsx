import { useEffect, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { defaults, valid, type Settings } from './palette'
import { useTheme } from './useTheme'
import { Studio } from './Studio'

function Applied({ settings }: { settings: Settings }) {
  useTheme(settings)
  return null
}

type Props = { open: boolean; sample: boolean; close: () => void }

export function Appearance({ open, sample, close }: Props) {
  const [saved, setSaved] = useState(defaults)
  const [status, setStatus] = useState<'loading' | 'fallback' | 'ready'>('loading')

  useEffect(() => {
    async function load() {
      try {
        const result = isTauri() ? await invoke<unknown>('load_appearance') : defaults
        if (!valid(result)) return setStatus('fallback')
        setSaved(result)
        setStatus('ready')
      } catch {
        setStatus('fallback')
      }
    }
    void load()
  }, [])

  async function apply(settings: Settings) {
    if (isTauri()) await invoke<void>('save_appearance', { settings })
    setSaved(settings)
    setStatus('ready')
  }

  return open
    ? <Studio saved={saved} status={status} sample={sample} close={close} apply={apply} />
    : <Applied settings={saved} />
}

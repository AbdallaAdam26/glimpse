import { invoke, isTauri } from '@tauri-apps/api/core'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Languages, type LanguageHooks, type OpenFile } from './languages'

const nothing = { files: new Map(), problems: new Map() } as Languages['snapshot']
const never = () => () => {}

/** Whether this folder's programs may run, and the language tools that do. */
export function useTools(folder: string | undefined, docs: readonly OpenFile[], onEdit: LanguageHooks['onEdit']) {
  const [allowed, setAllowed] = useState<{ folder: string; value: boolean }>()
  const change = useRef(onEdit)
  useEffect(() => { change.current = onEdit })

  useEffect(() => {
    if (!folder || !isTauri()) return
    let live = true
    invoke<boolean>('tools_allowed', { id: folder }).then(value => { if (live) setAllowed({ folder, value }) }, () => {})
    return () => { live = false }
  }, [folder])

  const on = !!folder && allowed?.folder === folder && allowed.value
  const languages = useMemo(() => on ? new Languages(folder!, { onEdit: (edits, seen) => change.current(edits, seen) }) : undefined, [on, folder])
  useEffect(() => () => languages?.end(), [languages])
  useEffect(() => languages?.sync(docs.filter(doc => doc.relativePath)), [languages, docs])
  const { files, problems } = useSyncExternalStore(languages?.subscribe ?? never, languages?.get ?? (() => nothing))

  return {
    /** Nothing until it is known. */
    asked: !!folder && allowed?.folder === folder, on, languages, files, problems,
    async allow(value: boolean) {
      if (!folder) return
      await invoke('allow_tools', { id: folder, allow: value })
      setAllowed({ folder, value })
    },
  }
}

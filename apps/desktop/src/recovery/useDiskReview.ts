import { useCallback, useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

export function useDiskReview(path: string, buffer: string) {
  const [request, setRequest] = useState(0)
  const [disk, setDisk] = useState<string>()
  const [error, setError] = useState('')
  const [displayed, setDisplayed] = useState(false)
  const displayRef = useCallback((node: HTMLDivElement | null) => {
    setDisplayed(!!node?.querySelector('[data-baseline="disk"]'))
  }, [])

  useEffect(() => {
    let active = true
    invoke<string>('read_active_disk', { path }).then(text => {
      if (typeof text !== 'string') throw Error('Invalid disk response.')
      if (active) setDisk(text)
    }).catch(reason => {
      if (active) setError('Couldn’t read the file on disk. ' + String(reason))
    })
    return () => { active = false }
  }, [path, request])

  function refresh() {
    setDisk(undefined)
    setError('')
    setDisplayed(false)
    setRequest(value => value + 1)
  }

  const reviewed = disk === buffer || displayed ? disk : undefined
  return { disk, reviewed, error, displayRef, refresh }
}

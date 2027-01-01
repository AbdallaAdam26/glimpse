import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Author } from '../code/changes'

export type ChangeKind = 'added' | 'modified' | 'deleted' | 'conflict'
export type Change = { relativePath: string; kind: ChangeKind }
export type GitStatus = { branch: string | null; upstream: boolean; ahead: number; behind: number; changes: Change[]; hidden: number; truncated: boolean }

/** The state of the folder's Git repository, and the earlier text of the files on screen. */
export function useGit(folder: string | undefined, shown: ReadonlyArray<string | undefined>) {
  /** Undefined while unknown, and null when the folder has no repository. */
  const [status, setStatus] = useState<GitStatus | null>()
  const [problem, setProblem] = useState('')
  const [originals, setOriginals] = useState<ReadonlyMap<string, string | null>>(new Map())
  const [turn, setTurn] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    setStatus(undefined)
    setOriginals(new Map())
  }, [folder])

  useEffect(() => {
    if (!folder) return
    let live = true
    invoke<GitStatus | null>('git_status', { id: folder }).then(
      next => { if (live) { setStatus(next); setProblem('') } }, reason => { if (live) { setStatus(undefined); setProblem(String(reason)) } })
    return () => { live = false }
  }, [folder, turn])

  const tracked = !!status
  const paths = shown.filter(path => path !== undefined).join('\n')
  useEffect(() => {
    if (!folder || !tracked || !paths) return
    let live = true
    for (const relativePath of paths.split('\n')) {
      invoke<string | null>('git_original', { id: folder, relativePath }).then(
        text => { if (live) setOriginals(previous => previous.get(relativePath) === text && previous.has(relativePath) ? previous : new Map(previous).set(relativePath, text)) }, () => {})
    }
    return () => { live = false }
  }, [folder, tracked, paths, turn])

  /** Looks again soon. Several calls in a row count as one. */
  const refresh = useCallback((wait = 250) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setTurn(turn => turn + 1), wait)
  }, [])
  useEffect(() => {
    const again = () => refresh(0)
    addEventListener('focus', again)
    return () => { removeEventListener('focus', again); clearTimeout(timer.current) }
  }, [refresh])

  return { status, problem, originals, refresh }
}

/** Who last changed each line of a file, while that is switched on. */
export function useAuthors(folder: string | undefined, relativePath: string | undefined, text: string | undefined, on: boolean) {
  const [found, setFound] = useState<{ path: string; list: readonly Author[] }>()
  useEffect(() => {
    if (!on || !folder || !relativePath || text === undefined) return setFound(undefined)
    let live = true
    const timer = setTimeout(() => {
      invoke<Author[]>('git_authors', { id: folder, relativePath, text }).then(
        list => { if (live) setFound({ path: relativePath, list }) }, () => { if (live) setFound(undefined) })
    }, 500)
    return () => { live = false; clearTimeout(timer) }
  }, [on, folder, relativePath, text])
  return found?.path === relativePath ? found?.list : undefined
}

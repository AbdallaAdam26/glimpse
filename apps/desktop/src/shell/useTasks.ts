import { invoke } from '@tauri-apps/api/core'
import { useRef } from 'react'
import { quote, runFile, taskFiles, tasksIn, type Place, type Task } from './tasks'

/** Reads the folder for things to run, and finds the files that output points to. */
export function useTasks(folder: string | undefined, current: string | undefined, root: string | undefined) {
  const known = useRef<{ folder: string; at: number; files: Promise<string[]> }>(undefined)

  function files() {
    if (!folder) return Promise.resolve([])
    if (known.current?.folder !== folder || Date.now() - known.current.at > 5000) {
      known.current = { folder, at: Date.now(), files: invoke<{ files: string[] }>('workspace_files', { id: folder }).then(result => result.files, () => []) }
    }
    return known.current.files
  }

  async function tasks(): Promise<Task[]> {
    const list = new Set(await files())
    const has = (path: string) => list.has(path)
    // The project around the open file comes first, then the one at the top.
    const parts = current?.split('/').slice(0, -1) ?? []
    const folders = parts.map((_, at) => parts.slice(0, parts.length - at).join('/') + '/')
    const near = folders.find(prefix => taskFiles.some(name => has(prefix + name)))
    const found: Task[] = []
    const file = current && runFile(current)
    if (file) found.push(file)
    for (const prefix of near ? [near, ''] : ['']) {
      const texts = new Map<string, string>()
      for (const name of taskFiles) {
        if (!has(prefix + name)) continue
        const text = await invoke<{ text: string }>('peek_workspace_file', { id: folder, relativePath: prefix + name }).then(result => result.text, () => undefined)
        if (text !== undefined) texts.set(name, text)
      }
      const within = prefix.slice(0, -1)
      for (const task of tasksIn(texts, name => has(prefix + name))) {
        found.push(prefix ? { label: task.label, command: 'cd ' + quote(within) + ' && ' + task.command, about: within } : task)
      }
    }
    return found.filter((task, at) => found.findIndex(other => other.command === task.command) === at)
  }

  /** The file in this folder that a path in some output means. */
  async function find(place: Place): Promise<Place | undefined> {
    const list = await files()
    let path = place.path.replaceAll('\\', '/')
    if (root && path.startsWith(root.replaceAll('\\', '/'))) path = path.slice(root.length)
    else if (/^(?:\/|[A-Za-z]:)/.test(path)) return
    path = path.replace(/^(?:\.\.?\/)+/, '')
    if (list.includes(path)) return { ...place, path }
    const ending = list.filter(file => file.endsWith('/' + path))
    return ending.length === 1 ? { ...place, path: ending[0] } : undefined
  }
  return { tasks, find }
}

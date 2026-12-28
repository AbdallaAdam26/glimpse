import { invoke } from '@tauri-apps/api/core'
import { useLayoutEffect, useState } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import { DependencyMap } from '../../editor/diagram/DependencyMap'
import type { WorkspaceFile } from '../../search/search'
import { DefinitionPeek } from '../ImportPeek'
import { relativeSource, validTarget } from '../peek'

type Props = {
  workspace: WorkspaceFile
  path: string
  block: BlockContext
  jump: (line: number) => void
}

export function Dependencies({ workspace, path, block, jump }: Props) {
  const { id, relativePath } = workspace
  const [attempt, retry] = useState(0)
  const [paths, setPaths] = useState<Map<string, string | null> | null>()
  useLayoutEffect(() => {
    let active = true
    const eligible = block.imports?.map(item => item.specifier).filter(specifier => relativeSource(path, specifier))
    const specifiers = [...new Set(eligible)].slice(0, 16)
    async function resolve() {
      const result = await invoke<unknown>('resolve_workspace_imports', { id, fromPath: path, specifiers })
      if (!active) return
      if (!Array.isArray(result) || result.length !== specifiers.length) throw Error()
      setPaths(new Map(specifiers.map((specifier, index) => {
        const target = result[index]
        if (target !== null && !validTarget(path, relativePath, specifier, target)) throw Error()
        return [specifier, target]
      })))
    }
    setPaths(undefined)
    resolve().catch(() => { if (active) setPaths(null) })
    return () => { active = false }
  }, [id, relativePath, path, block, attempt])

  if (paths === undefined) return <p role="status">Resolving workspace imports…</p>
  if (!paths) return <p role="alert">Couldn’t resolve imports in this folder.
    <button className="action" onClick={() => retry(attempt + 1)}>Retry</button>
  </p>
  return <DependencyMap block={block} paths={paths} jump={jump}
    renderPeek={(item, expected) => paths.get(item.specifier) === expected &&
      <DefinitionPeek key={item.local} item={item} workspace={workspace} path={path} expected={expected} />} />
}

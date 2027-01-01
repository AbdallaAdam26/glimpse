import { invoke } from '@tauri-apps/api/core'
import { useEffect, useState } from 'react'
import type { BlockContext } from '../editor/blockContext'
import { callerTarget } from '../context/workspace/callerPaths'
import type { OpenDoc } from '../useDocument'

/** Somewhere else in the project that this code touches. */
export type Link = {
  name: string
  detail: string
  line?: number
  column?: number
  relativePath?: string
  imported?: string
  excerpt?: string
}
export type Connections = { usedBy: Link[]; uses: Link[]; searching: boolean; partial: boolean }

const fileName = (path: string) => path.split('/').pop() ?? path
const importLimit = 16

function localConnections(block: BlockContext): Connections {
  const usedBy = (block.callers ?? []).map(({ name, line, excerpt }) => ({ name, line, excerpt, detail: 'line ' + line }))
  const uses: Link[] = []
  for (const { kind, label, targetLine } of block.facts) {
    if (kind !== 'call' || targetLine === undefined || uses.some(link => link.name === label)) continue
    if (targetLine === block.line) continue
    uses.push({ name: label, line: targetLine, detail: 'line ' + targetLine })
  }
  for (const { local, imported, specifier } of block.imports ?? []) {
    if (!uses.some(link => link.name === local)) uses.push({ name: local, imported, detail: specifier })
  }
  return { usedBy, uses, searching: false, partial: false }
}

export function useConnections(doc: OpenDoc, folder: string | undefined, block: BlockContext | null): Connections | null {
  const [found, setFound] = useState<{ block: BlockContext; value: Connections }>()
  const { path, relativePath } = doc

  useEffect(() => {
    if (!block || !folder || !relativePath) return
    const id = folder
    const target = { id, path, relativePath }
    const abort = new AbortController()
    const base = localConnections(block)
    const publish = (value: Connections) => { if (!abort.signal.aborted) setFound({ block, value }) }

    async function outgoing() {
      const specifiers = [...new Set((block!.imports ?? []).map(item => item.specifier))].slice(0, importLimit)
      if (!specifiers.length) return base.uses
      const paths = await invoke<Array<string | null>>('resolve_workspace_imports', { id, fromPath: path, specifiers })
      return base.uses.map(link => {
        const resolved = link.line === undefined ? paths[specifiers.indexOf(link.detail)] : undefined
        return resolved ? { ...link, relativePath: resolved, detail: fileName(resolved) } : link
      })
    }

    async function incoming() {
      if (!callerTarget(path, block!.signature)) return { links: [], partial: false }
      const { namedExport, scan } = await import('../context/workspace/scan')
      const exported = namedExport(doc.text, path, block!)
      if (!exported) return { links: [], partial: false }
      publish({ ...base, searching: true })
      const { groups, omissions } = await scan(target, exported, abort.signal)
      const links = groups.flatMap(group => group.sites.map((site): Link => ({
        name: fileName(group.relativePath), detail: 'line ' + site.line, line: site.line, column: site.column,
        relativePath: group.relativePath, excerpt: site.preview.trim(),
      })))
      return { links, partial: omissions.length > 0 }
    }

    const timer = setTimeout(async () => {
      const uses = await outgoing().catch(() => base.uses)
      base.uses = uses
      publish({ ...base })
      const more = await incoming().catch(() => ({ links: [] as Link[], partial: true }))
      publish({ uses, usedBy: [...base.usedBy, ...more.links], searching: false, partial: more.partial })
    }, 250)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
    // Each edit or caret move to another block publishes a new block, which restarts the search.
  }, [block, folder, path, relativePath])

  if (!block) return null
  return found?.block === block ? found.value : localConnections(block)
}

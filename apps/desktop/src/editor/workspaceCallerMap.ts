type CallerGroup = { relativePath: string, sites: readonly { line: number, column: number }[] }

const maxFiles = 12

function shortestSuffix(path: string[], paths: string[][]) {
  let length = 1
  for (const other of paths) {
    if (path === other) continue
    let shared = 0
    while (shared < path.length && path.at(-shared - 1) === other.at(-shared - 1)) shared++
    length = Math.max(length, shared + 1)
  }
  return path.slice(-length).join('/')
}

export function workspaceCallerMap<T extends CallerGroup>(groups: readonly T[]): {
  nodes: { group: T, label: string }[]
  omitted: number
} {
  const files = groups.filter(group => group.sites.length > 0)
  const paths = files.map(group => group.relativePath.split('/'))
  const nodes = files.slice(0, maxFiles).map((group, index) => ({
    group, label: shortestSuffix(paths[index], paths),
  }))
  return { nodes, omitted: files.length - nodes.length }
}

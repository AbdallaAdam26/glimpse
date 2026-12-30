export function folderLabels(files: string[]) {
  const groups = new Map<string, string[][]>()
  for (const path of files) {
    const parts = path.split('/')
    const name = parts.at(-1)!.toLowerCase()
    const group = groups.get(name)
    if (group) group.push(parts)
    else groups.set(name, [parts])
  }

  const labels = new Map<string, string>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const children = new Map<string, Set<string>>()
    for (const parts of group) {
      let prefix = ''
      for (const part of parts) {
        if (!children.has(prefix)) children.set(prefix, new Set())
        children.get(prefix)!.add(part)
        prefix += part + '/'
      }
    }
    for (const parts of group) {
      const path = parts.join('/')
      if (path.lastIndexOf('/') < 32) continue
      const label: string[] = []
      let prefix = ''
      let nested = false
      for (let i = 0; i < parts.length - 1; i++) {
        const part = parts[i]
        const branch = children.get(prefix)!.size > 1
        if (prefix && branch) nested = true
        if (branch || i === parts.length - 2) label.push(part)
        else if (label.at(-1) !== '…') label.push('…')
        prefix += part + '/'
      }
      if (nested) labels.set(path, label.join('/') + '/')
    }
  }
  return labels
}

const scattered = 5

/** Lower is better. Undefined means the path does not match. */
function score(path: string, term: string) {
  const lower = path.toLowerCase()
  const name = lower.slice(lower.lastIndexOf('/') + 1)
  if (name === term || lower === term) return 0
  if (name.startsWith(term)) return 1
  if (name.includes(term)) return 2
  if (lower.includes(term)) return 3
  const words = term.split(/\s+/)
  if (words.length > 1 && words.every(word => lower.includes(word))) return 4
  let at = 0
  for (const char of term) {
    at = lower.indexOf(char, at) + 1
    if (!at) return
  }
  return scattered
}

export function rankFiles(paths: string[], query: string, limit = 50) {
  const term = query.trim().toLowerCase().replaceAll('\\', '/')
  if (!term) return paths.slice(0, limit)
  const found = paths.flatMap(path => {
    const value = score(path, term)
    return value === undefined ? [] : [{ path, value }]
  })
  // Scattered letters only help when nothing contains the words themselves.
  const close = found.filter(item => item.value < scattered)
  return (close.length ? close : found)
    .sort((a, b) => a.value - b.value || a.path.length - b.path.length || (a.path < b.path ? -1 : 1))
    .slice(0, limit)
    .map(item => item.path)
}

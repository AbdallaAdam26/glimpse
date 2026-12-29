const excluded = /^(?:node_modules|bower_components|vendors?|third[-_]?party|deps|pods|dist|build|out|target|coverage|generated|__generated__|gen|cache|tmp|venv|env|__pycache__|fixtures?|__fixtures__|mocks?|__mocks__|examples?|samples?|docs?|private|keys)$/i
const testFolder = /^(?:__tests__|tests?)$/i

function safeParts(path: string) {
  if (typeof path !== 'string' || !path || path.length > 512 || !/^[\p{L}\p{M}\p{N}_$./-]+$/u.test(path)) return
  const parts = path.split('/')
  if (parts.length > 64 || parts.some(part => !part || part.startsWith('.') || part.endsWith('.'))) return
  const file = parts.pop()!
  if (!parts.some(part => excluded.test(part))) return { parts, file }
}

function describe(path: string) {
  const parsed = safeParts(path)
  if (!parsed) return
  const { parts, file } = parsed
  const match = /^(.+)\.([cm]?[jt]s|[jt]sx|py)$/i.exec(file)
  if (!match || /(?:^|\.)env\./i.test(file)) return
  const extension = match[2].toLowerCase()
  const python = extension === 'py'
  const name = match[1]
  const stem = python ? name.replace(/^test_|_test$/i, '') : name.replace(/\.(test|spec)$/i, '')
  if (!stem || stem.startsWith('.') || stem.endsWith('.') ||
      /(?:^|[._-])(?:min|generated|gen|bundle|vendor|d)(?:[._-]|$)/i.test(stem)) return
  const folder = parts.findIndex(part => testFolder.test(part))
  if (folder !== -1) {
    if (python && stem === name) return
    if (parts.slice(folder + 1).some(part => testFolder.test(part))) return
  }
  return { parts, extension, python, stem, folder, test: folder !== -1 || stem !== name }
}

type File = NonNullable<ReturnType<typeof describe>>

function proximity(source: File, test: File) {
  const directory = source.parts.join('/')
  if (test.folder === -1) return directory === test.parts.join('/') ? 0 : undefined
  const before = test.parts.slice(0, test.folder)
  const after = test.parts.slice(test.folder + 1)
  if (directory === [...before, ...after].join('/')) return 1
  if (['src', 'lib'].some(root => directory === [...before, root, ...after].join('/'))) return 2
}

function rustFile(path: string) {
  const parsed = safeParts(path)
  if (!parsed) return
  const { parts, file } = parsed
  if (!file.endsWith('.rs')) return
  const root = Math.max(parts.lastIndexOf('src'), parts.lastIndexOf('tests'))
  if (root < 0 || parts.some((part, i) => i !== root && testFolder.test(part))) return
  const mirror = parts[root] === 'tests'
  const local = !mirror && file === 'tests.rs'
  const module = parts.slice(root + 1)
  if (!local && file !== 'mod.rs') module.push(file.slice(0, -3))
  if (mirror && module[0] === 'common') return
  if (!module.length || module.some(part => !/^[_\p{ID_Start}]\p{ID_Continue}*$/u.test(part) ||
      excluded.test(part) || /^(?:test|tests|__tests__|mod|integration_tests?)$/.test(part))) return
  if (module.length === 1 && /^(?:lib|main)$/.test(module[0])) return
  return { crate: parts.slice(0, root).join('/'), module: module.join('/'), test: local || mirror,
    rank: Number(mirror || file === 'mod.rs') }
}

function rustRelated(current: string, paths: string[]) {
  const origin = rustFile(current)
  if (!origin) return []
  const ranked: string[][] = [[], []]
  for (const path of new Set(paths)) {
    const other = rustFile(path)
    if (other && other.crate === origin.crate && other.module === origin.module && other.test !== origin.test) {
      ranked[other.rank].push(path)
    }
  }
  return [...ranked[0].sort(), ...ranked[1].sort()]
}

export function relatedTests(current: string, paths: string[]): string[] {
  if (typeof current === 'string' && current.endsWith('.rs')) return rustRelated(current, paths)
  const origin = describe(current)
  if (!origin) return []
  const matches: Array<{ path: string; rank: number }> = []
  for (const path of new Set(paths)) {
    const other = describe(path)
    if (!other || origin.stem !== other.stem || origin.python !== other.python || origin.test === other.test) continue
    const distance = origin.test ? proximity(other, origin) : proximity(origin, other)
    if (distance === undefined) continue
    matches.push({ path, rank: distance * 2 + Number(other.extension !== origin.extension) })
  }
  matches.sort((a, b) => a.rank - b.rank || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return matches.map(match => match.path)
}

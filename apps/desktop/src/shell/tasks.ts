export type Task = { label: string; command: string; about?: string }

/** Keeps a name as one word for the shell, whatever it contains. */
export const quote = (text: string) => /^[\w@%+=:,./-]+$/.test(text) ? text : "'" + text.replaceAll("'", `'\\''`) + "'"

export const taskFiles = ['package.json', 'deno.json', 'Cargo.toml', 'go.mod', 'pyproject.toml', 'Makefile', 'justfile', 'composer.json', 'mix.exs', 'Package.swift', 'pubspec.yaml', 'build.gradle', 'build.gradle.kts', 'pom.xml', 'Gemfile', 'CMakeLists.txt']

/** Names that start with a dash are left out, since they would be read as options. */
function scripts(text: string): string[] {
  try {
    const found = (JSON.parse(text) as { scripts?: unknown }).scripts
    return found && typeof found === 'object' ? Object.entries(found).filter(([name, value]) => typeof value === 'string' && !name.startsWith('-')).map(([name]) => name) : []
  } catch {
    return []
  }
}

/** What the project says can be run, read from the files it keeps for that. */
export function tasksIn(files: ReadonlyMap<string, string>, has: (path: string) => boolean): Task[] {
  const tasks: Task[] = []
  const add = (command: string, label = command, about?: string) => tasks.push({ label, command, about })
  const node = files.get('package.json')
  if (node !== undefined) {
    const runner = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lock') || has('bun.lockb') ? 'bun' : 'npm'
    for (const name of scripts(node)) add(runner + ' run ' + quote(name), name, runner)
    add(runner + ' install', 'Install packages', runner)
  }
  if (files.has('Cargo.toml')) for (const name of ['run', 'test', 'check']) add('cargo ' + name)
  if (files.has('go.mod')) { add('go run .'); add('go test ./...') }
  if (files.has('pyproject.toml')) add((has('uv.lock') ? 'uv run pytest' : 'python3 -m pytest'))
  if (files.has('Package.swift')) { add('swift run'); add('swift test') }
  if (files.has('mix.exs')) { add('mix run'); add('mix test') }
  if (files.has('pubspec.yaml')) { add('dart run'); add('dart test') }
  if (files.has('pom.xml')) add('mvn test')
  if (files.has('build.gradle') || files.has('build.gradle.kts')) { const gradle = has('gradlew') ? './gradlew' : 'gradle'; add(gradle + ' build'); add(gradle + ' test') }
  const composer = files.get('composer.json')
  if (composer !== undefined) for (const name of scripts(composer)) add('composer run ' + quote(name), name, 'composer')
  const make = files.get('Makefile')
  if (make !== undefined) {
    const names = new Set([...make.matchAll(/^([A-Za-z][\w.-]*)\s*:(?!=)/gm)].map(([, name]) => name))
    for (const name of names) add('make ' + name, name, 'make')
  }
  const just = files.get('justfile')
  if (just !== undefined) for (const [, name] of just.matchAll(/^@?([A-Za-z_][\w-]*)\s*:(?!=)/gm)) add('just ' + name, name, 'just')
  return tasks.slice(0, 40)
}

const runners: Array<[RegExp, string]> = [
  [/\.[cm]?[jt]s$/i, 'node'], [/\.tsx$|\.jsx$/i, 'npx tsx'], [/\.py$/i, 'python3'], [/\.rb$/i, 'ruby'], [/\.php$/i, 'php'], [/\.go$/i, 'go run'],
  [/\.(?:sh|bash)$/i, 'bash'], [/\.zsh$/i, 'zsh'], [/\.swift$/i, 'swift'], [/\.java$/i, 'java'], [/\.lua$/i, 'lua'], [/\.pl$/i, 'perl'], [/\.r$/i, 'Rscript'],
  [/\.jl$/i, 'julia'], [/\.dart$/i, 'dart run'], [/\.exs$/i, 'elixir'], [/\.zig$/i, 'zig run'], [/\.kts$/i, 'kotlinc -script'], [/\.scala$/i, 'scala'], [/\.hs$/i, 'runghc'], [/\.ml$/i, 'ocaml'],
]

/** How to run one file by itself, if there is a usual way. */
export function runFile(relativePath: string): Task | undefined {
  const runner = runners.find(([pattern]) => pattern.test(relativePath))?.[1]
  // A name that starts with a dash would be read as an option.
  const path = relativePath.startsWith('-') ? './' + relativePath : relativePath
  return runner && !/\.d\.ts$/.test(path) ? { label: 'Run this file', command: runner + ' ' + quote(path), about: runner } : undefined
}

export type Place = { path: string; line?: number; column?: number }

/** Finds places in code that a program's output points to. */
export function placesIn(text: string): Array<Place & { from: number; to: number }> {
  const found: Array<Place & { from: number; to: number }> = []
  const add = (path: string, line: string | undefined, column: string | undefined, from: number, length: number) => {
    if (!found.some(other => from < other.to && from + length > other.from)) {
      found.push({ path, line: line ? Number(line) : undefined, column: column ? Number(column) : undefined, from, to: from + length })
    }
  }
  for (const match of text.matchAll(/File "([^"]+)", line (\d+)/g)) add(match[1], match[2], undefined, match.index, match[0].length)
  for (const match of text.matchAll(/((?:file:\/\/)?(?:\.{0,2}\/|[A-Za-z]:\\)?[\w@.+-]+(?:[\\/][\w@.+ -]*[\w@+-][\w@.+-]*)*\.[A-Za-z]\w{0,9})(?::(\d+)(?::(\d+))?|\((\d+)(?:,(\d+))?\))/g)) {
    add(match[1].replace(/^file:\/\//, ''), match[2] ?? match[4], match[3] ?? match[5], match.index, match[0].length)
  }
  return found.sort((a, b) => a.from - b.from)
}

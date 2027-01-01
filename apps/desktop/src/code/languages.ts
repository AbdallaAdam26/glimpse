import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { StreamLanguage, type StreamParser } from '@codemirror/language'
import { c, cpp, csharp, java, kotlin } from '@codemirror/legacy-modes/mode/clike'
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile'
import { go } from '@codemirror/legacy-modes/mode/go'
import { ruby } from '@codemirror/legacy-modes/mode/ruby'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { standardSQL } from '@codemirror/legacy-modes/mode/sql'
import { swift } from '@codemirror/legacy-modes/mode/swift'
import { toml } from '@codemirror/legacy-modes/mode/toml'
import { yaml } from '@codemirror/legacy-modes/mode/yaml'
import type { Extension } from '@codemirror/state'
import { readingLanguage, supportsContext } from '../editor/languages'

const colored: Array<[RegExp, StreamParser<unknown>]> = [
  [/(?:\.toml|^Cargo\.lock)$/i, toml], [/\.ya?ml$/i, yaml], [/\.(?:sh|bash|zsh)$|^\.(?:bash|zsh)rc$/i, shell],
  [/\.go$/i, go], [/\.java$/i, java], [/\.kts?$/i, kotlin], [/\.cs$/i, csharp], [/\.[ch]$/i, c],
  [/\.(?:cc|cpp|cxx|hpp|hh)$/i, cpp], [/\.swift$/i, swift], [/\.rb$|^(?:Gem|Rake)file$/i, ruby], [/\.sql$/i, standardSQL],
  [/^Dockerfile|\.dockerfile$/i, dockerFile],
]

export function codeLanguage(path: string): Extension {
  if (supportsContext(path)) return readingLanguage(path)
  if (/\.(?:json|jsonc)$/i.test(path)) return json()
  if (/\.(?:css|scss|less)$/i.test(path)) return css()
  if (/\.(?:html?|svg|xml)$/i.test(path)) return html()
  if (/\.mdx?$/i.test(path)) return markdown()
  const name = path.split(/[\\/]/).pop() ?? path
  const mode = colored.find(([pattern]) => pattern.test(name))?.[1]
  return mode ? StreamLanguage.define(mode) : []
}

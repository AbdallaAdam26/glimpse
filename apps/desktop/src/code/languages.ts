import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { StreamLanguage, type StreamParser } from '@codemirror/language'
import { csharp, kotlin } from '@codemirror/legacy-modes/mode/clike'
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile'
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
  [/\.kts?$/i, kotlin], [/\.cs$/i, csharp], [/\.swift$/i, swift], [/\.rb$|^(?:Gem|Rake)file$/i, ruby], [/\.sql$/i, standardSQL],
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

type Parser = StreamParser<any>
/** Languages that are only fetched once a file needs them. */
const later: Array<[RegExp, () => Promise<Parser>]> = [
  [/\.lua$/i, () => import('@codemirror/legacy-modes/mode/lua').then(mode => mode.lua)],
  [/\.(?:scala|sc|sbt)$/i, () => import('@codemirror/legacy-modes/mode/clike').then(mode => mode.scala)],
  [/\.dart$/i, () => import('@codemirror/legacy-modes/mode/clike').then(mode => mode.dart)],
  [/\.(?:m|mm)$/i, () => import('@codemirror/legacy-modes/mode/clike').then(mode => mode.objectiveC)],
  [/\.(?:glsl|vert|frag|metal|wgsl|hlsl)$/i, () => import('@codemirror/legacy-modes/mode/clike').then(mode => mode.shader)],
  [/\.r(?:md|profile)?$/i, () => import('@codemirror/legacy-modes/mode/r').then(mode => mode.r)],
  [/\.jl$/i, () => import('@codemirror/legacy-modes/mode/julia').then(mode => mode.julia)],
  [/\.(?:pl|pm|t)$/i, () => import('@codemirror/legacy-modes/mode/perl').then(mode => mode.perl)],
  [/\.(?:hs|lhs)$/i, () => import('@codemirror/legacy-modes/mode/haskell').then(mode => mode.haskell)],
  [/\.elm$/i, () => import('@codemirror/legacy-modes/mode/elm').then(mode => mode.elm)],
  [/\.(?:erl|hrl)$/i, () => import('@codemirror/legacy-modes/mode/erlang').then(mode => mode.erlang)],
  [/\.(?:clj|cljs|cljc|edn)$/i, () => import('@codemirror/legacy-modes/mode/clojure').then(mode => mode.clojure)],
  [/\.(?:ml|mli)$/i, () => import('@codemirror/legacy-modes/mode/mllike').then(mode => mode.oCaml)],
  [/\.(?:fs|fsi|fsx)$/i, () => import('@codemirror/legacy-modes/mode/mllike').then(mode => mode.fSharp)],
  [/\.(?:lisp|cl|el)$/i, () => import('@codemirror/legacy-modes/mode/commonlisp').then(mode => mode.commonLisp)],
  [/\.(?:scm|ss|rkt)$/i, () => import('@codemirror/legacy-modes/mode/scheme').then(mode => mode.scheme)],
  [/\.(?:groovy|gradle)$|^Jenkinsfile$/i, () => import('@codemirror/legacy-modes/mode/groovy').then(mode => mode.groovy)],
  [/\.ps[md]?1$/i, () => import('@codemirror/legacy-modes/mode/powershell').then(mode => mode.powerShell)],
  [/\.(?:f|for|f90|f95|f03)$/i, () => import('@codemirror/legacy-modes/mode/fortran').then(mode => mode.fortran)],
  [/\.(?:pas|pp|dpr)$/i, () => import('@codemirror/legacy-modes/mode/pascal').then(mode => mode.pascal)],
  [/\.(?:cob|cbl)$/i, () => import('@codemirror/legacy-modes/mode/cobol').then(mode => mode.cobol)],
  [/\.d$/i, () => import('@codemirror/legacy-modes/mode/d').then(mode => mode.d)],
  [/\.cr$/i, () => import('@codemirror/legacy-modes/mode/crystal').then(mode => mode.crystal)],
  [/\.(?:vb|bas)$/i, () => import('@codemirror/legacy-modes/mode/vb').then(mode => mode.vb)],
  [/\.tcl$/i, () => import('@codemirror/legacy-modes/mode/tcl').then(mode => mode.tcl)],
  [/\.(?:v|sv|svh)$/i, () => import('@codemirror/legacy-modes/mode/verilog').then(mode => mode.verilog)],
  [/\.vhdl?$/i, () => import('@codemirror/legacy-modes/mode/vhdl').then(mode => mode.vhdl)],
  [/\.(?:asm|s)$/i, () => import('@codemirror/legacy-modes/mode/gas').then(mode => mode.gas)],
  [/\.wat$/i, () => import('@codemirror/legacy-modes/mode/wast').then(mode => mode.wast)],
  [/\.proto$/i, () => import('@codemirror/legacy-modes/mode/protobuf').then(mode => mode.protobuf)],
  [/\.(?:tex|sty|cls)$/i, () => import('@codemirror/legacy-modes/mode/stex').then(mode => mode.stex)],
  [/\.(?:diff|patch)$/i, () => import('@codemirror/legacy-modes/mode/diff').then(mode => mode.diff)],
  [/\.cmake$|^CMakeLists\.txt$/i, () => import('@codemirror/legacy-modes/mode/cmake').then(mode => mode.cmake)],
  [/^nginx.*\.conf$/i, () => import('@codemirror/legacy-modes/mode/nginx').then(mode => mode.nginx)],
  [/\.(?:ini|properties|cfg|conf|editorconfig)$/i, () => import('@codemirror/legacy-modes/mode/properties').then(mode => mode.properties)],
  [/\.(?:styl)$/i, () => import('@codemirror/legacy-modes/mode/stylus').then(mode => mode.stylus)],
  [/\.sass$/i, () => import('@codemirror/legacy-modes/mode/sass').then(mode => mode.sass)],
  [/\.(?:pug|jade)$/i, () => import('@codemirror/legacy-modes/mode/pug').then(mode => mode.pug)],
  [/\.coffee$/i, () => import('@codemirror/legacy-modes/mode/coffeescript').then(mode => mode.coffeeScript)],
  [/\.feature$/i, () => import('@codemirror/legacy-modes/mode/gherkin').then(mode => mode.gherkin)],
]

const proseLike = /\.(?:txt|log|csv|tsv|text)$|^(?:license|licence|copying|notice|authors|readme|changelog)$/i
const common = new Set(`abstract and as assert async await begin break case catch class const continue def default defer defmodule defp delete do else elsif elif end enum
  export extends extern false final finally fn for foreach from func function goto if impl implements import in include inline input instanceof interface is let local
  loop match module mut namespace new nil not null object of operator or override package private protected pub public query raise rec record ref require return scalar self
  static struct super switch template test then this throw trait true try type typedef union unless until use using val var virtual void when where while with yield`.split(/\s+/))

/** Colors text, numbers, comments and common words in languages nothing else here knows. */
export const anyLanguage: Parser = {
  name: 'any',
  startState: () => ({ until: '' }),
  token(stream, state) {
    if (state.until) {
      if (!stream.skipTo(state.until)) { stream.skipToEnd(); return 'comment' }
      stream.match(state.until)
      state.until = ''
      return 'comment'
    }
    if (stream.eatSpace()) return null
    if (stream.match('/*')) { state.until = '*/'; return 'comment' }
    if (stream.match('<!--')) { state.until = '-->'; return 'comment' }
    if (stream.match(/^(?:\/\/|--(?=\s|$)|#(?=[\s!]|$)|;;)/)) { stream.skipToEnd(); return 'comment' }
    const quote = stream.peek()
    if (quote === '"' || quote === '`' || quote === "'" && stream.match(/^'(?:\\.|[^'\\])*'/, false)) {
      stream.next()
      for (let sign = stream.next(); sign && sign !== quote; sign = stream.next()) if (sign === '\\') stream.next()
      return 'string'
    }
    if (stream.match(/^(?:0x[\da-f_]+|\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?)\w*/i)) return 'number'
    if (stream.match(/^@[\p{L}_][\p{L}\p{N}_.]*/u)) return 'meta'
    const word = stream.match(/^[\p{L}_$][\p{L}\p{N}_$]*/u) as RegExpMatchArray | null
    if (word) {
      if (common.has(word[0])) return 'keyword'
      if (stream.match(/^\s*\(/, false)) return 'variableName.function'
      return /^\p{Lu}.*\p{Ll}/u.test(word[0]) ? 'typeName' : null
    }
    stream.next()
    return null
  },
  languageData: { commentTokens: { line: '//' }, closeBrackets: { brackets: ['(', '[', '{', '"'] } },
}

/** Colors for files `codeLanguage` leaves plain. */
export async function laterLanguage(path: string): Promise<Extension> {
  const name = path.split(/[\\/]/).pop() ?? path
  if (supportsContext(path) || colored.some(([pattern]) => pattern.test(name)) || /\.(?:jsonc?|css|scss|less|html?|svg|xml|mdx?)$/i.test(name) || proseLike.test(name)) return []
  if (/\.(?:vue|svelte|astro|hbs|ejs|erb|heex|twig|liquid|njk)$/i.test(name)) return html()
  const known = later.find(([pattern]) => pattern.test(name))
  return StreamLanguage.define(known ? await known[1]() : anyLanguage)
}

import { cppLanguage } from '@codemirror/lang-cpp'
import { goLanguage } from '@codemirror/lang-go'
import { javaLanguage } from '@codemirror/lang-java'
import { php, phpLanguage } from '@codemirror/lang-php'
import { languageDataProp } from '@codemirror/language'
import { ContextTracker } from '@lezer/lr'
import type { Tree } from './enclosing'

/** Languages read by translating them into the shape Glimpse already understands. */
export type Translated = 'go' | 'java' | 'c' | 'php'

/**
 * In Go, a statement ends at the end of a line after these words. The parser's own list leaves out `true` and `false`,
 * and it forgets where it was at a comment. Tokens without a name in the parser only have a number.
 */
const ending = /^(?:IncDecOp|Rune|String|Number|break|continue|return|fallthrough|[)\]}])$/
const identifier = 184, yesOrNo = 190, nil = 191
const spaceOrComment = (term: number) => term === 1 || term >= 178 && term <= 183
const go = goLanguage.configure({
  contextTracker: new ContextTracker<boolean>({
    start: false,
    shift: (before, term) => spaceOrComment(term) ? before : term === identifier || term === yesOrNo || term === nil ||
      ending.test(goLanguage.parser.nodeSet.types[term]?.name ?? ''),
  }),
})

const languages = [
  { id: 'go', files: /\.go$/i, reader: go, data: goLanguage.data },
  { id: 'java', files: /\.java$/i, reader: javaLanguage, data: javaLanguage.data },
  { id: 'c', files: /\.(?:c|h|cc|cpp|cxx|hh|hpp|hxx)$/i, reader: cppLanguage, data: cppLanguage.data },
  { id: 'php', files: /\.(?:php|phtml)$/i, reader: php(), data: phpLanguage.data },
] as const

export function translatedReader(path: string) {
  return languages.find(({ files }) => files.test(path))?.reader
}

export function translatedLanguage(tree: Tree): Translated | undefined {
  const data = tree.type.prop(languageDataProp)
  return languages.find(language => language.data === data)?.id
}

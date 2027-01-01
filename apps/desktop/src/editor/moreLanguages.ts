import { cppLanguage } from '@codemirror/lang-cpp'
import { goLanguage } from '@codemirror/lang-go'
import { javaLanguage } from '@codemirror/lang-java'
import { php, phpLanguage } from '@codemirror/lang-php'
import { languageDataProp } from '@codemirror/language'
import type { Tree } from './enclosing'

/** Languages read by translating them into the shape Glimpse already understands. */
export type Translated = 'go' | 'java' | 'c' | 'php'

const languages = [
  { id: 'go', files: /\.go$/i, reader: goLanguage, data: goLanguage.data },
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

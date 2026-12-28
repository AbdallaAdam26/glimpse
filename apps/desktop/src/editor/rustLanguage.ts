import { rustLanguage } from '@codemirror/lang-rust'
import { Language, languageDataProp } from '@codemirror/language'
import { Parser, type Input, type TreeFragment } from '@lezer/common'
import type { Tree } from './enclosing'

function identifierInput(text: string) {
  return text.replace(/(?![\x00-\x7f])\p{XID_Continue}/gu, char => 'Z'.repeat(char.length))
}

class RustParser extends Parser {
  createParse(input: Input, fragments: readonly TreeFragment[], ranges: readonly { from: number, to: number }[]) {
    return rustLanguage.parser.startParse({
      length: input.length,
      lineChunks: input.lineChunks,
      chunk: from => identifierInput(input.chunk(from)),
      read: (from, to) => identifierInput(input.read(from, to)),
    }, fragments, ranges)
  }
}

export const rustReader = new Language(rustLanguage.data, new RustParser(), [], 'rust')

export function rustTree(tree: Tree) {
  return tree.type.prop(languageDataProp) === rustLanguage.data
}

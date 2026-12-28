import { Text } from '@codemirror/state'
import type { BlockContext } from '../../editor/blockContext'
import { maxBlockLength } from '../../editor/completeBlock'
import { rustContext } from '../../editor/rustContext'
import { rustReader } from '../../editor/rustLanguage'

export function matchesRustAttribute(source: string, startLine: number, block: BlockContext) {
  if (source.length > maxBlockLength || !block.signature) return false
  const root = rustReader.parser.parse(source).topNode.firstChild
  if (root?.name !== 'AttributeItem' || root.from !== 0 || root.to !== source.length) return false
  const fn = root.getChild('FunctionItem')
  if (!fn) return false
  const parsed = rustContext(Text.of(source.split('\n')), fn, block.revision)
  return !!parsed && parsed.line + startLine - 1 === block.line && parsed.signature === block.signature
}

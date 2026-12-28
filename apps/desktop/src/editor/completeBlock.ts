import type { Node } from './enclosing'

export const maxBlockLength = 128_000

export function completeBlock(root: Node) {
  if (root.to - root.from > maxBlockLength) return false
  const cursor = root.cursor()
  let depth = 0
  for (let count = 0; count < 25_000; count++) {
    if (cursor.type.isError) return false
    if (cursor.firstChild()) {
      if (++depth > 128) return false
      continue
    }
    while (depth && !cursor.nextSibling()) {
      cursor.parent()
      depth--
    }
    if (!depth) return true
  }
  return false
}

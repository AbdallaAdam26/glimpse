import { attachmentRange } from './attachmentRange'

export const maxExcerpts = 4

type Excerpt = {
  request: { relativePath: string }
  text: string
  range: NonNullable<ReturnType<typeof attachmentRange>>
}

export function contextSource(primary: string, items: readonly Excerpt[]): string | null {
  if (items.length > maxExcerpts) return null
  const paths = new Set<string>()
  const sources = [primary]
  for (const item of items) {
    const path = item?.request?.relativePath
    if (typeof path !== 'string' || !path || paths.has(path) || !item.range) return null
    const { line, endLine, source, bytes } = item.range
    const checked = attachmentRange(item.text, line, endLine)
    if (!checked || checked.source !== source || checked.bytes !== bytes) return null
    paths.add(path)
    sources.push(checked.source)
  }
  return sources.join('\n\n')
}

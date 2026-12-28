import { sourceWarnings } from './sourceWarnings'

export function contextOmissions(source: string, omitted: ReadonlySet<number>): { source: string; lines: number[] } | null {
  const flagged = new Set(sourceWarnings(source).map(warning => warning.line))
  for (const line of omitted) {
    if (!flagged.has(line)) return null
  }
  const lines = [...flagged]
  if (!omitted.size) return { source, lines }

  let line = 0
  const preview = source.replace(/([^\r\n]*)(\r\n?|\n|$)/g, (whole, _, ending) =>
    omitted.has(++line) ? '[omitted]' + ending : whole)
  return { source: preview, lines }
}

import { warningOmissions } from './sourceWarnings'

export function contextOmissions(source: string, omitted: ReadonlySet<number>): { source: string; lines: number[] } | null {
  const plan = warningOmissions(source, omitted)
  if (!plan) return null
  const { hidden, lines } = plan
  if (!omitted.size) return { source, lines }

  let line = 0
  const preview = source.replace(/([^\r\n]*)(\r\n?|\n|$)/g, (whole, _, ending) =>
    hidden.has(++line) ? '[omitted]' + ending : whole)
  return { source: preview, lines }
}

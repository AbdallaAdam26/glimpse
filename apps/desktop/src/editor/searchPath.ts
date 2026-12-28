const encoder = new TextEncoder()

export function pathFilterError(value: string): string | null {
  if (value === '') return null
  if (typeof value !== 'string') return 'Use text for the path filter.'
  if (value.length > 128 || encoder.encode(value).length > 128) return 'Use at most 128 UTF-8 bytes for the path filter.'
  if (/[\0\uD800-\uDFFF]/u.test(value)) {
    return 'Use valid text without null characters in the path filter.'
  }
  if (/[\r\n]/.test(value)) return 'Keep the path filter on one line.'
  return null
}

export function matchesSearchPath(relativePath: string, value: string): boolean {
  return typeof relativePath === 'string' && pathFilterError(value) === null && relativePath.includes(value)
}

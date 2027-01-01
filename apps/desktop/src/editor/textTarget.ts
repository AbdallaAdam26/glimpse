export type TextTarget = { line: number, column: number, query: string }

export function validQuery(query: string) {
  return typeof query === 'string' && query.length > 0 && query.length <= 128 &&
    !/[\r\n\uD800-\uDFFF]/u.test(query) && new TextEncoder().encode(query).length <= 128
}

export function readCache(cache: Map<string, string>, key: string): unknown {
  const entry = cache.get(key)
  if (entry === undefined) return null
  return JSON.parse(entry)
}

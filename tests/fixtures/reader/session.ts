export function requireAuth(cookie: string | undefined, cache: Map<string, string>, now: number) {
  if (!cookie) return false
  return validateSession(cookie, cache, now)
}

function validateSession(key: string, cache: Map<string, string>, now: number) {
  const session = readCache(cache, key)
  if (!session || typeof session !== "object") return false
  if (!("expiresAt" in session)) return false
  const expiry = session.expiresAt
  if (typeof expiry !== "number") return false
  return expiry > now
}

function readCache(cache: Map<string, string>, key: string): unknown {
  const entry = cache.get(key)
  if (entry === undefined) return null
  return JSON.parse(entry)
}

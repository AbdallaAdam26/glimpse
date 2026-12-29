import { readCache } from './cache'

export function validateSession(key: string, cache: Map<string, string>, now: number) {
  const session = readCache(cache, key)
  if (!session || typeof session !== "object") return false
  if (!("expiresAt" in session)) return false
  const expiry = session.expiresAt
  if (typeof expiry !== "number") return false
  return expiry > now
}

import { validateSession } from './session'

export function requireAuth(cookie: string | undefined, cache: Map<string, string>, now: number) {
  if (!cookie) return false
  return validateSession(cookie, cache, now)
}

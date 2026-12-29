import { requireAuth } from './middleware'

export function authorize(cookie: string | undefined, cache: Map<string, string>, now: number) {
  return requireAuth(cookie, cache, now)
}

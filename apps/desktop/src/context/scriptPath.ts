import { sourceExtension } from '../editor/modulePaths'

export function matchesScriptPath(current: string, specifier: string, target: string) {
  const parts = current.split('/').slice(0, -1)
  for (const segment of specifier.split('/')) {
    if (segment === '..') {
      if (!parts.pop()) return false
    } else if (segment !== '.') parts.push(segment)
  }
  const base = parts.join('/')
  if (sourceExtension.test(specifier)) return target === base
  const stem = target.replace(sourceExtension, '')
  return stem === base || stem === base + '/index'
}

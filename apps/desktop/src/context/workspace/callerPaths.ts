import { sourceExtension } from '../../editor/modulePaths'
import { relativeSource, validTarget } from '../peek'

export function callerTarget(path: string, signature: string) {
  if (path.endsWith('.rs')) return /^pub\b/.test(signature)
  return path.endsWith('.py') || (sourceExtension.test(path) && /^export\b/.test(signature))
}

export function callerCandidate(current: string, candidate: string, specifier?: string) {
  if (candidate === current) return false
  if (current.endsWith('.rs')) {
    if (!candidate.endsWith('.rs') || candidate.includes('\\')) return false
    const module = current.slice(current.lastIndexOf('/') + 1, -3)
    return validTarget(candidate, candidate, specifier ?? 'self::' + module, current)
  }
  if (!current.endsWith('.py')) return sourceExtension.test(candidate) && !/\.d\.[cm]?ts$/i.test(candidate)

  const folder = current.slice(0, current.lastIndexOf('/') + 1)
  if (!candidate.startsWith(folder) || !/^[^/\\]+\.py$/.test(candidate.slice(folder.length))) return false
  return specifier === undefined || (relativeSource(candidate, specifier) &&
    current === folder + specifier.slice(1) + '.py')
}

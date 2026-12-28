import { sourceExtension } from '../../editor/modulePaths'
import { relativeSource } from '../peek'

export function callerCandidate(current: string, candidate: string, specifier?: string) {
  if (candidate === current) return false
  if (!current.endsWith('.py')) return sourceExtension.test(candidate) && !/\.d\.[cm]?ts$/i.test(candidate)

  const folder = current.slice(0, current.lastIndexOf('/') + 1)
  if (!candidate.startsWith(folder) || !/^[^/\\]+\.py$/.test(candidate.slice(folder.length))) return false
  return specifier === undefined || (relativeSource(candidate, specifier) &&
    current === folder + specifier.slice(1) + '.py')
}

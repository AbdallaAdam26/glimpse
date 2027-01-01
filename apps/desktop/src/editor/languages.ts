import { javascript } from '@codemirror/lang-javascript'
import { rustReader } from './rustLanguage'
import { pythonReader } from './pythonStructure'
import { sourceExtension } from './modulePaths'
import { translatedReader } from './moreLanguages'

export function isPython(path: string) {
  return /\.pyi?$/i.test(path)
}

export function isRust(path: string) {
  return /\.rs$/i.test(path)
}

export function supportsAnalysis(path: string): boolean {
  return sourceExtension.test(path) || isPython(path)
}

export function supportsReading(path: string): boolean {
  return supportsAnalysis(path) || isRust(path)
}

export function supportsContext(path: string): boolean {
  return supportsAnalysis(path) || isRust(path) || !!translatedReader(path)
}

export function readingLanguage(path: string) {
  if (isRust(path)) return rustReader
  const other = translatedReader(path)
  if (other) return other
  return isPython(path) ? pythonReader : javascript({
    typescript: /\.[cm]?tsx?$/i.test(path), jsx: /\.[jt]sx$/i.test(path),
  })
}

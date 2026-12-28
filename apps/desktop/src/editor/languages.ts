import { javascript } from '@codemirror/lang-javascript'
import { rustReader } from './rustLanguage'
import { pythonReader } from './pythonStructure'
import { sourceExtension } from './modulePaths'

export function isPython(path: string) {
  return /\.pyi?$/i.test(path)
}

export function supportsAnalysis(path: string): boolean {
  return sourceExtension.test(path) || isPython(path)
}

export function supportsReading(path: string): boolean {
  return supportsAnalysis(path) || /\.rs$/i.test(path)
}

export function readingLanguage(path: string) {
  if (/\.rs$/i.test(path)) return rustReader
  return isPython(path) ? pythonReader : javascript({
    typescript: /\.[cm]?tsx?$/i.test(path), jsx: /\.[jt]sx$/i.test(path),
  })
}

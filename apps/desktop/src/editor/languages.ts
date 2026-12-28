import { javascript } from '@codemirror/lang-javascript'
import { pythonReader } from './pythonStructure'
import { sourceExtension } from './modulePaths'

export function isPython(path: string) {
  return /\.pyi?$/i.test(path)
}

export function supportsReading(path: string): boolean {
  return sourceExtension.test(path) || isPython(path)
}

export function readingLanguage(path: string) {
  return isPython(path) ? pythonReader : javascript({
    typescript: /\.[cm]?tsx?$/i.test(path), jsx: /\.[jt]sx$/i.test(path),
  })
}

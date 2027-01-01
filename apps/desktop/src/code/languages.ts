import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import type { Extension } from '@codemirror/state'
import { readingLanguage, supportsContext } from '../editor/languages'

export function codeLanguage(path: string): Extension {
  if (supportsContext(path)) return readingLanguage(path)
  if (/\.(?:json|jsonc)$/i.test(path)) return json()
  if (/\.css$/i.test(path)) return css()
  if (/\.html?$/i.test(path)) return html()
  if (/\.mdx?$/i.test(path)) return markdown()
  return []
}

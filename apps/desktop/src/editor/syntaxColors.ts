import { HighlightStyle, syntaxHighlighting, type TagStyle } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { declarationTokens } from './declarationTokens'
import { tags } from '@lezer/highlight'
import { tokenMetrics } from './tokenMetrics'

const tokens: [string, string, TagStyle['tag']][] = [
  ['keyword', '#c5a5eb', [tags.keyword, tags.modifier]],
  ['variable', '#d9dce2', [tags.variableName, tags.self]],
  ['property', '#d9dce2', [tags.propertyName, tags.attributeName]],
  ['function', '#9cc5fe', [tags.function(tags.variableName), tags.function(tags.propertyName)]],
  ['type', '#87cbcc', [tags.typeName, tags.tagName]],
  ['class', 'var(--type, #87cbcc)', tags.className],
  ['punctuation', 'var(--ink, #d9dce2)', tags.punctuation],
  ['string', '#e8bb8c', [tags.string, tags.regexp, tags.escape, tags.attributeValue]],
  ['number', '#e3a9a2', tags.number],
  ['constant', '#e3a9a2', [tags.bool, tags.null, tags.atom, tags.constant(tags.name)]],
  ['operator', '#d9dce2', [tags.operator, tags.operatorKeyword, tags.function(tags.punctuation)]],
  ['comment', '#a3acb7', tags.comment],
]

function style(key: string, fallback: string) {
  const base = key === 'class' ? 'type' : key === 'parameter' ? 'variable' : undefined
  const weight = base ? 'var(--' + base + '-weight, normal)' : 'normal'
  const slant = base ? 'var(--' + base + '-style, normal)' : key === 'comment' ? 'italic' : 'normal'
  return {
    color: 'var(--' + key + ', ' + fallback + ')',
    fontWeight: 'var(--' + key + '-weight, ' + weight + ')',
    fontStyle: 'var(--' + key + '-style, ' + slant + ')',
  }
}

const colors = HighlightStyle.define(tokens.map(([key, fallback, tag]) => ({ tag, ...style(key, fallback) })))
const declarations = EditorView.theme({
  '.glimpse-parameter, .glimpse-parameter span': style('parameter', 'var(--variable, #d9dce2)'),
  '.glimpse-class, .glimpse-class span': style('class', 'var(--type, #87cbcc)'),
  '.glimpse-punctuation, .glimpse-punctuation span': style('punctuation', 'var(--ink, #d9dce2)'),
})

export const syntaxColors = [
  syntaxHighlighting(colors), declarationTokens, declarations,
  tokenMetrics([...tokens.map(([key]) => key), 'parameter']),
]
export const plainTextMetrics = tokenMetrics([])

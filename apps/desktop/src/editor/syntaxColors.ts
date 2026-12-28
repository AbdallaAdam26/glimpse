import { HighlightStyle, syntaxHighlighting, type TagStyle } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { tokenMetrics } from './tokenMetrics'

const tokens: [string, string, TagStyle['tag']][] = [
  ['keyword', '#c5a5eb', [tags.keyword, tags.modifier]],
  ['variable', '#d9dce2', [tags.variableName, tags.self]],
  ['property', '#d9dce2', [tags.propertyName, tags.attributeName]],
  ['function', '#9cc5fe', [tags.function(tags.variableName), tags.function(tags.propertyName)]],
  ['type', '#87cbcc', [tags.typeName, tags.className, tags.tagName]],
  ['string', '#e8bb8c', [tags.string, tags.regexp, tags.escape, tags.attributeValue]],
  ['number', '#e3a9a2', tags.number],
  ['constant', '#e3a9a2', [tags.bool, tags.null, tags.atom, tags.constant(tags.name)]],
  ['operator', '#d9dce2', [tags.operator, tags.operatorKeyword, tags.function(tags.punctuation)]],
  ['comment', '#a3acb7', tags.comment],
]

const colors = HighlightStyle.define(tokens.map(([key, fallback, tag]) => ({
  tag,
  color: `var(--${key}, ${fallback})`,
  fontWeight: `var(--${key}-weight, normal)`,
  fontStyle: `var(--${key}-style, ${key === 'comment' ? 'italic' : 'normal'})`,
})))

export const syntaxColors = [syntaxHighlighting(colors), tokenMetrics(tokens.map(([key]) => key))]
export const plainTextMetrics = tokenMetrics([])

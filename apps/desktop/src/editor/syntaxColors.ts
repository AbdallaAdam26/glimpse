import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'

export const syntaxColors = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier], color: 'var(--keyword, #c5a5eb)' },
  { tag: [tags.variableName, tags.self], color: 'var(--variable, #d9dce2)' },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--property, #d9dce2)' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--function, #9cc5fe)' },
  { tag: [tags.typeName, tags.className, tags.tagName], color: 'var(--type, #87cbcc)' },
  { tag: [tags.string, tags.regexp, tags.escape, tags.attributeValue], color: 'var(--string, #e8bb8c)' },
  { tag: tags.number, color: 'var(--number, #e3a9a2)' },
  { tag: [tags.bool, tags.null, tags.atom, tags.constant(tags.name)], color: 'var(--constant, #e3a9a2)' },
  { tag: [tags.operator, tags.operatorKeyword, tags.function(tags.punctuation)], color: 'var(--operator, #d9dce2)' },
  { tag: tags.comment, color: 'var(--comment, #a3acb7)', fontStyle: 'italic' },
]))

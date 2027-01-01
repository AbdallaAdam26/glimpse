import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

const colors = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.operatorKeyword], color: 'var(--code-keyword)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--code-function)' },
  { tag: [t.typeName, t.className, t.tagName, t.namespace], color: 'var(--code-type)' },
  { tag: [t.string, t.regexp, t.escape, t.attributeValue, t.special(t.string)], color: 'var(--code-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--code-number)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--code-property)' },
  { tag: [t.comment, t.meta], color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: [t.punctuation, t.operator, t.bracket], color: 'var(--code-punctuation)' },
  { tag: t.heading, color: 'var(--ink)', fontWeight: '600' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: '600' },
  { tag: [t.link, t.url], color: 'var(--ink)' },
])

const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--ink-code)', backgroundColor: 'var(--code-back)', fontSize: 'var(--code-size)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.65', overscrollBehavior: 'contain' },
  '.cm-content': { padding: '10px 0 40vh', caretColor: 'var(--ink)' },
  '.cm-line': { padding: '0 20px 0 6px' },
  // A wrapped line continues further in than it started.
  '.cm-hang': { paddingLeft: 'calc(6px + var(--hang))', textIndent: 'calc(-1 * var(--hang))' },
  '.cm-cursor': { borderLeftColor: 'var(--ink)', borderLeftWidth: '1.5px' },
  // Solid, so code scrolled sideways passes behind the line numbers.
  '.cm-gutters': { backgroundColor: 'var(--code-back)', border: 'none', color: 'var(--ink-faint)' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 0 0 10px', minWidth: '32px' },
  '.cm-explained.cm-gutterElement': { boxShadow: 'none' },
  '.cm-lineNumbers .cm-explained': { background: 'linear-gradient(rgb(255 255 255 / 34%), rgb(255 255 255 / 34%)) 6px 0 / 2px 100% no-repeat' },
  '.cm-foldGutter .cm-gutterElement': { width: '14px', padding: '0', cursor: 'default' },
  '.cm-foldPlaceholder': { margin: '0 4px', padding: '0 6px', border: 'none', borderRadius: '4px', backgroundColor: 'rgb(255 255 255 / 11%)', color: 'var(--ink-dim)' },
  '.cm-guides': {
    backgroundImage: 'repeating-linear-gradient(to right, rgb(255 255 255 / 9%) 0 1px, transparent 1px var(--guide))',
    backgroundSize: 'var(--guides) 100%', backgroundRepeat: 'no-repeat', backgroundPosition: '6px 0',
  },
  '.cm-activeLine': { backgroundColor: 'rgb(255 255 255 / 3.5%)' },
  '.cm-activeLineGutter': { backgroundColor: 'rgb(255 255 255 / 3.5%)', color: 'var(--ink-dim)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
    { backgroundColor: 'var(--selection)' },
  '.cm-selectionMatch': { backgroundColor: 'rgb(255 255 255 / 7%)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'rgb(255 255 255 / 12%)', color: 'inherit' },
  '.cm-searchMatch': { backgroundColor: 'rgb(229 192 123 / 24%)', borderRadius: '2px' },
  '.cm-searchMatch-selected': { backgroundColor: 'rgb(229 192 123 / 46%)' },
  '.cm-thing': { borderBottom: '1.5px solid var(--tone)', paddingBottom: '1px' },
  '.cm-evidence': { backgroundColor: 'var(--lit)', boxShadow: 'inset 2px 0 var(--focus)' },
}, { dark: true })

export const appearance = [theme, syntaxHighlighting(colors)]

/** The parts of the Language Server Protocol that Glimpse uses. Lines and characters count from zero. */
export type Position = { line: number; character: number }
export type Range = { start: Position; end: Position }
export type TextEdit = { range: Range; newText: string }
export type Location = { uri: string; range: Range }
export type Diagnostic = { range: Range; message: string; severity?: 1 | 2 | 3 | 4; source?: string; code?: string | number; data?: unknown }
export type WorkspaceEdit = {
  changes?: Record<string, TextEdit[]>
  documentChanges?: Array<{ textDocument: { uri: string; version?: number | null }; edits: TextEdit[] } | { kind: string }>
}
export type Markup = string | { kind?: string; language?: string; value: string } | Markup[]
export type CompletionItem = {
  label: string; detail?: string; documentation?: Markup; sortText?: string; filterText?: string
  labelDetails?: { detail?: string; description?: string }
  kind?: number; insertText?: string; insertTextFormat?: number; textEditText?: string
  textEdit?: { newText: string; range?: Range; insert?: Range; replace?: Range }
  additionalTextEdits?: TextEdit[]; data?: unknown; commitCharacters?: string[]; deprecated?: boolean
}
export type CompletionList = {
  isIncomplete?: boolean; items: CompletionItem[]
  itemDefaults?: { editRange?: Range | { insert: Range; replace: Range }; insertTextFormat?: number; data?: unknown }
}
export type Signature = { label: string; documentation?: Markup; parameters?: Array<{ label: string | [number, number]; documentation?: Markup }>; activeParameter?: number | null }
export type SignatureHelp = { signatures: Signature[]; activeSignature?: number; activeParameter?: number | null }
export type Command = { title: string; command: string; arguments?: unknown[] }
export type CodeAction = { title: string; kind?: string; edit?: WorkspaceEdit; command?: Command; isPreferred?: boolean; disabled?: unknown; data?: unknown }
export type DocumentSymbol = { name: string; kind: number; range?: Range; selectionRange?: Range; location?: Location; children?: DocumentSymbol[] }

type FileFilter = { scheme?: string; pattern: { glob: string } }
export type Capabilities = {
  completionProvider?: { triggerCharacters?: string[]; resolveProvider?: boolean }
  signatureHelpProvider?: { triggerCharacters?: string[] }
  hoverProvider?: unknown; definitionProvider?: unknown; referencesProvider?: unknown; renameProvider?: unknown
  documentFormattingProvider?: unknown; documentSymbolProvider?: unknown; diagnosticProvider?: { identifier?: string }
  codeActionProvider?: boolean | { resolveProvider?: boolean }; executeCommandProvider?: { commands: string[] }
  textDocumentSync?: number | { change?: number; save?: boolean | object }
  workspace?: { fileOperations?: { willRename?: { filters: FileFilter[] } } }
}

const kinds: Record<number, string> = {
  1: 'text', 2: 'method', 3: 'function', 4: 'constructor', 5: 'property', 6: 'value', 7: 'class', 8: 'interface', 9: 'module', 10: 'property',
  11: 'unit', 12: 'value', 13: 'enum', 14: 'keyword', 15: 'snippet', 16: 'color', 17: 'file', 18: 'reference', 19: 'folder', 20: 'enum member',
  21: 'constant', 22: 'struct', 23: 'event', 24: 'operator', 25: 'type parameter',
}
export const kindName = (kind: number | undefined) => kinds[kind ?? 0] ?? ''

const symbols: Record<number, string> = {
  2: 'module', 3: 'namespace', 4: 'package', 5: 'class', 6: 'method', 7: 'property', 8: 'field', 9: 'constructor', 10: 'enum', 11: 'interface', 12: 'function',
  13: 'variable', 14: 'constant', 22: 'enum member', 23: 'struct', 24: 'event', 26: 'type parameter',
}
export const symbolKind = (kind: number) => symbols[kind] ?? ''

/** A path as an address, with everything but the slashes made safe. */
export function toUri(path: string) {
  const parts = path.replace(/^\\\\\?\\(?=[A-Za-z]:)/, '').replaceAll('\\', '/').split('/').map(encodeURIComponent)
  return 'file://' + (path.startsWith('/') ? '' : '/') + parts.join('/')
}

/** Programs write addresses in slightly different ways, so they are only compared as paths. */
export function toPath(uri: string) {
  if (!uri.startsWith('file://')) return ''
  try {
    const path = decodeURIComponent(uri.slice('file://'.length).replace(/^[^/]*/, ''))
    // Windows gives Glimpse full paths in their long form, so that is how they are compared.
    return /^\/[A-Za-z]:/.test(path) ? '\\\\?\\' + path[1].toUpperCase() + path.slice(2).replaceAll('/', '\\') : path
  } catch {
    return ''
  }
}

/** Where each line starts, whatever kind of line ending the text uses. */
function lineStarts(text: string) {
  const starts = [0]
  for (const { 0: ending, index } of text.matchAll(/\r\n?|\n/g)) starts.push(index + ending.length)
  return starts
}

export function offsets(text: string) {
  const starts = lineStarts(text)
  return {
    at({ line, character }: Position) {
      if (line >= starts.length) return text.length
      const next = starts[line + 1] ?? text.length + 1
      // A character past the end of a line means the end of that line.
      let end = Math.min(next, text.length)
      if (next <= text.length) while (end > starts[line] && /[\r\n]/.test(text[end - 1]) && end > next - 2) end--
      return Math.min(starts[line] + character, end)
    },
    position(offset: number): Position {
      let low = 0
      let high = starts.length - 1
      while (low < high) {
        const middle = (low + high + 1) >> 1
        if (starts[middle] <= offset) low = middle
        else high = middle - 1
      }
      return { line: low, character: offset - starts[low] }
    },
  }
}

export function applyEdits(text: string, edits: readonly TextEdit[]) {
  const where = offsets(text)
  const list = edits.map(({ range, newText }, order) => ({ from: where.at(range.start), to: where.at(range.end), newText, order }))
    .sort((a, b) => a.from - b.from || a.to - b.to || a.order - b.order)
  let result = ''
  let done = 0
  for (const { from, to, newText } of list) {
    if (from < done || to < from) throw new Error('These changes overlap.')
    result += text.slice(done, from) + newText
    done = to
  }
  return result + text.slice(done)
}

/** The one stretch that differs between two texts. */
export function difference(before: string, after: string) {
  let from = 0
  const shortest = Math.min(before.length, after.length)
  while (from < shortest && before.charCodeAt(from) === after.charCodeAt(from)) from++
  let same = 0
  while (same < shortest - from && before.charCodeAt(before.length - 1 - same) === after.charCodeAt(after.length - 1 - same)) same++
  // Never cut a pair of characters that belong together, or a line ending.
  const joined = (text: string, at: number) => at > 0 && at < text.length &&
    (/[\uDC00-\uDFFF]/.test(text[at]) || text[at] === '\n' && text[at - 1] === '\r')
  while (from > 0 && (joined(before, from) || joined(after, from))) from--
  while (same > 0 && (joined(before, before.length - same) || joined(after, after.length - same))) same--
  return { from, to: before.length - same, text: after.slice(from, after.length - same) }
}

/** What a change would do to each file, or nothing when it also wants to move or remove files. */
export function editsByFile(edit: WorkspaceEdit): Map<string, TextEdit[]> | undefined {
  const result = new Map<string, TextEdit[]>()
  const add = (uri: string, edits: TextEdit[]) => {
    if (edits.length) result.set(toPath(uri), [...result.get(toPath(uri)) ?? [], ...edits])
  }
  if (edit.documentChanges) {
    for (const change of edit.documentChanges) {
      if (!('textDocument' in change)) return
      add(change.textDocument.uri, change.edits)
    }
  } else for (const [uri, edits] of Object.entries(edit.changes ?? {})) add(uri, edits)
  return result.has('') ? undefined : result
}

/** Documentation split into code and plain words. Markup is never turned into page content. */
export function readMarkup(value: Markup | undefined): Array<{ code: string } | { text: string }> {
  if (!value) return []
  if (Array.isArray(value)) return value.flatMap(readMarkup)
  if (typeof value === 'object' && value.language) return [{ code: value.value }]
  const plain = typeof value === 'object' && value.kind === 'plaintext'
  const source = typeof value === 'string' ? value : value.value
  const parts: Array<{ code: string } | { text: string }> = []
  const words = (text: string) => {
    const tidy = plain ? text.trim() : text
      .replace(/^\s*(?:---+|\*\*\*+)\s*$/gm, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/(\*\*|__)(?=\S)([^]*?\S)\1/g, '$2')
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/\\([\\`*_{}[\]()#+.!<>-])/g, '$1')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/\n{3,}/g, '\n\n').trim()
    if (tidy) parts.push({ text: tidy })
  }
  let rest = 0
  if (!plain) {
    for (const block of source.matchAll(/^[ \t]*(`{3,}|~{3,})[^\n]*\n([^]*?)(?:^[ \t]*\1[ \t]*$|(?![^]))/gm)) {
      words(source.slice(rest, block.index))
      if (block[2].trim()) parts.push({ code: block[2].replace(/\s+$/, '') })
      rest = block.index + block[0].length
    }
  }
  words(source.slice(rest))
  return parts
}

/** The protocol's snippet, in the form the editor reads. Choices keep their first option. */
export function readSnippet(text: string) {
  return text
    .replace(/\$\{(\d+)\|((?:\\.|[^|\\])*?)(?:,(?:\\.|[^|\\])*)?\|\}/g, (_, at, first: string) => '${' + at + ':' + first.split(',')[0] + '}')
    .replace(/(\\*)\$(\d+|\{\d+\})/g, (all, slashes: string, at: string) => slashes.length % 2 ? all : slashes + '${' + at.replace(/[{}]/g, '') + '}')
    .replace(/\\([$\\])/g, (_, sign: string) => sign === '$' ? '$' : '\\')
}

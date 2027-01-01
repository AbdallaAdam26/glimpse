import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { invoke } from '@tauri-apps/api/core'
import type { Hint } from '../code/links'
import type { BlockContext } from '../editor/blockContext'
import { contextUpdates } from '../editor/contextUpdates'
import { definitions, languageOf, type Definition, type Found } from '../editor/definition'
import { findExportTarget } from '../editor/exports'
import { readingLanguage, supportsContext } from '../editor/languages'
import type { Suggestion } from '../editor/suggestions'
import type { Results } from '../search/search'
import { explainLocally } from './local'
import { pictureFor } from './picture'
import { lead } from './story'
import { subjectFor } from './subject'

type Source = {
  folder: string | undefined; path: string; text: string; relativePath?: string
  /** What an open tab holds, which can be newer than the file on disk. */
  opened: (relativePath: string) => string | undefined
}
/** A spot in this file, or in another one when there is a path. */
type Place = { relativePath?: string; path: string; text: string; line: number; column: number }

const families = [/\.(?:[cm]?[jt]s|[jt]sx)$/i, /\.pyi?$/i, /\.rs$/i, /\.go$/i, /\.java$/i, /\.(?:c|h|cc|cpp|cxx|hh|hpp|hxx)$/i, /\.(?:php|phtml)$/i]
const filesRead = 24

function read(path: string, text: string, at = 0) {
  const state = EditorState.create({ doc: text, selection: { anchor: at }, extensions: readingLanguage(path) })
  return { state, tree: ensureSyntaxTree(state, state.doc.length, 100) }
}

/** What a file defines for others: everything outside a function, and the methods of its types. */
function offered(path: string, text: string, name: string, owner?: string) {
  const { state, tree } = read(path, text)
  const language = tree && languageOf(path, tree)
  if (!language) return []
  const open = (item: Definition) => !item.source && (owner ? item.member && item.owner === owner
    : !item.member && /^(?:Script|SourceFile|Program|Template|DeclarationList)$/.test(item.scope.name))
  return (definitions(state.doc, tree, language).get(name) ?? []).filter(open).map(({ from }) => {
    const line = state.doc.lineAt(from)
    return { line: line.number, column: from - line.from + 1 }
  })
}

const reader = (id: string | undefined, { opened }: Source) => async (relativePath: string) =>
  opened(relativePath) ?? (await invoke<{ text: string }>('peek_workspace_file', { id, relativePath })).text

const folderOf = (path = '') => path.slice(0, path.lastIndexOf('/') + 1)

/** The names another file lets this one import. */
export async function namesIn(specifier: string, source: Source): Promise<Suggestion[]> {
  const { folder: id, relativePath } = source
  if (!id || !relativePath) return []
  const [target] = await invoke<Array<string | null>>('resolve_workspace_imports', { id, fromPath: source.path, specifiers: [specifier] })
  if (!target) return []
  const other = await reader(id, source)(target)
  const { state, tree } = read(target, other)
  const language = tree && languageOf(target, tree)
  if (!language) return []
  const top = (item: Definition) => !item.member && !item.source && item.scope.name === 'Script'
  return [...definitions(state.doc, tree, language)].filter(([name, list]) => list.some(top) &&
    (language === 'python' ? !name.startsWith('_') : findExportTarget(other, target, name)))
    .map(([label]) => ({ label, about: 'from ' + specifier, boost: 2 }))
}

/** Finds the place a name leads to, or says in words why there isn't one. */
export async function locate(found: Found, source: Source): Promise<Place | string> {
  const { folder: id, path, text, relativePath } = source
  if (found.kind === 'here') {
    const { doc } = EditorState.create({ doc: text })
    const line = doc.lineAt(found.at)
    return { path, text, line: line.number, column: found.at - line.from + 1 }
  }
  const peek = reader(id, source)
  if (!id || !relativePath) return '“' + found.name + '” is in another file. Open the folder to follow it.'

  if (found.kind === 'import') {
    const [target] = await invoke<Array<string | null>>('resolve_workspace_imports', { id, fromPath: path, specifiers: [found.specifier] })
    if (!target) return '“' + found.specifier + '” isn’t a file in this folder.'
    const other = await peek(target)
    const { imported } = found
    const only = imported ? offered(target, other, imported) : []
    const spot = imported && findExportTarget(other, target, imported) || (only.length === 1 ? only[0] : { line: 1, column: 1 })
    return { relativePath: target, path: target, text: other, line: spot.line, column: spot.column }
  }

  const { files } = found.kind === 'file' ? await invoke<{ files: string[] }>('workspace_files', { id }) : { files: [] }
  if (found.kind === 'file') {
    const matches = files.filter(file => ('/' + file).endsWith('/' + found.ending))
    const target = matches.find(file => folderOf(file) === folderOf(relativePath)) ?? (matches.length === 1 ? matches[0] : undefined)
    if (!target) return matches.length ? 'Several files are called ' + found.ending + '.' : found.ending + ' isn’t in this folder.'
    return { relativePath: target, path: target, text: await peek(target), line: 1, column: 1 }
  }

  const { name, owner, within } = found
  const family = families.find(pattern => pattern.test(path))!
  const ending = path.slice(path.lastIndexOf('.'))
  const { matches, truncated } = await invoke<Results>('search_workspace', {
    id, query: name, wholeWord: true, ...(/\.(?:go|java|php|py|rs)$/.test(path) && { pathContains: ending }),
  })
  const inside = (file: string) => !within || (within.endsWith('/') ? ('/' + folderOf(file)).endsWith('/' + within) : ('/' + file).endsWith('/' + within))
  const near = folderOf(relativePath)
  const candidates = [...new Set(matches.map(match => match.relativePath))].filter(file => family.test(file) && inside(file))
    .sort((a, b) => Number(folderOf(b) === near) - Number(folderOf(a) === near))
  const places: Place[] = []
  for (const file of candidates.slice(0, filesRead)) {
    const other = file === relativePath ? text : await peek(file).catch(() => '')
    for (const spot of offered(file, other, name, owner)) places.push({ relativePath: file, path: file, text: other, ...spot })
  }
  const close = places.filter(place => folderOf(place.relativePath) === near)
  const [only] = places.length === 1 ? places : close.length === 1 ? close : []
  if (only) return only
  if (places.length) return '“' + name + '” is defined in ' + places.length + ' places. Search the folder to see them all.'
  return 'Glimpse couldn’t find “' + name + '” in this folder.' + (truncated || candidates.length > filesRead ? ' Not every file was checked.' : '')
}

/** Reads the function at a place the way the panel would. */
function blockAt(path: string, text: string, at: number) {
  const { state, tree } = read(path, text, at)
  let found: BlockContext | null = null
  const reader = contextUpdates(path, block => { found = block })
  if (tree) reader.refresh(state)
  reader.cancel()
  return found as BlockContext | null
}

/** A short word on what a name is, for when the pointer rests on it. */
export async function describe(found: Found, source: Source): Promise<Hint | null> {
  // Looking through the whole folder is only worth it once the reader asks to go there.
  if (found.kind === 'elsewhere' || found.kind === 'file' || found.kind === 'import' && found.imported === null) return null
  const place = await locate(found, source).catch(() => '')
  if (typeof place === 'string' || !supportsContext(place.path)) return null
  const { path, text, line, column, relativePath } = place
  const row = EditorState.create({ doc: text }).doc.line(line)
  const where = relativePath ? relativePath.split('/').at(-1) + ', line ' + line : 'Line ' + line
  const block = blockAt(path, text, row.from + column - 1)
  const name = found.kind === 'import' && found.imported !== 'default' ? found.imported : found.name
  if (!block || block.name !== name && found.kind === 'here') return { code: row.text.trim().slice(0, 200), where }
  const picture = block.documentation ? undefined : pictureFor(text, path, block)
  const summary = picture ? lead(picture) : explainLocally(subjectFor(path, text, { line: block.line }, block, []), [], path).summary
  return summary ? { text: summary, where } : { code: row.text.trim().slice(0, 200), where }
}

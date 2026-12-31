import type { FileSteps } from './useFileHistory'
import type { Settings } from '../readerSettings'
import type { PinCommand } from '../pins/useWorkspacePins'
import type { SourceMode } from '../useSourceMode'
import { isTauri } from '@tauri-apps/api/core'
import type { EditorAction } from '../editor/editorActions'
import { modifier, optionModifier, wrapShortcut } from '../shortcuts'
import type { Choice } from './rank'

export type Panel = 'outline' | 'notes' | 'context'
export type WorkspaceActions = {
  path: string
  readingKeys: Settings['readingKeys']
  distractionFree: boolean
  canComplete: boolean
  lines?: { up: boolean, down: boolean, outdent: boolean }
  toggleDistractionFree: () => void
  relatedTo?: string
  reference?: () => void
  symbols?: () => void
  browseJumps: () => void
  bookmarks: () => void
  listIssues: () => void
  browseBlocks: () => void
  wrap: boolean
  toggleWrap: () => void
  fileSummaries: boolean
  toggleFileSummaries: () => void
  canInspect: boolean
  canExpandSyntax: boolean
  canRevealBlock: boolean
  canSelectBlock: boolean
  canSelectBlockMatches: boolean
  checkBlockCommands: (open: boolean) => void
  startWalkthrough?: () => void
  openDiagram?: () => void
  edits: { undo: boolean, redo: boolean }
  canBack: boolean
  canForward: boolean
  toggle: (panel: Panel) => void
  history: () => void
  editor: (action: EditorAction) => void
}

export type FocusCommand = { mode: Settings['focusDimming']; toggle: () => void }

type Commands = {
  inReference?: boolean
  steps: FileSteps
  pin?: PinCommand
  managePins?: () => void
  source: SourceMode
  workspace?: WorkspaceActions
  create: () => void
  open: () => void
  browse: () => void
  check: () => void
  compare: () => void
  copy: () => void
  save?: () => void
  fileHistory: () => void
  related: () => void
  quick: () => void
  search: () => void
  workspaceSymbols: () => void
  focus: FocusCommand
  reading: () => void
  appearance: () => void
}

export function commands(actions: Commands) {
  const list: Choice[] = []
  function add(title: string, detail: string, run: () => void, shortcut?: string, keywords?: string) {
    const repeated = title.toLowerCase().endsWith(' ' + detail.toLowerCase())
    list.push({ title, detail: repeated ? undefined : detail, run, shortcut, keywords })
  }

  const { workspace, save, source } = actions
  if (isTauri()) {
    add('Quick Open', 'Files', actions.quick, modifier + 'P', 'search workspace files')
    add('Find in Files', 'Files', actions.search, modifier === '⌘' ? '⇧⌘F' : 'Ctrl+Shift+F', 'search workspace folder text')
    add('Find Workspace Symbols', 'Files', actions.workspaceSymbols, modifier + 'T', 'search declarations functions classes rust')
    if (!source.readOnly && !actions.inReference) add('New File', 'Files', actions.create, modifier + 'N', 'create empty')
    add('Open file…', 'Files', actions.open, modifier + 'O')
    add('Browse folder…', 'Files', actions.browse, modifier === '⌘' ? '⇧⌘O' : 'Ctrl+Shift+O', 'open folder workspace')
    if (actions.managePins) add('Manage workspace pins', 'Files', actions.managePins, undefined, 'saved snapshot restore forget')
    if (workspace?.reference) add('Open reference file', 'Files', workspace.reference, undefined, 'split read-only workspace')
    if (!actions.inReference && !source.readOnly && save) add('Save file', 'Files', save, modifier + 'S')
    if (workspace && !actions.inReference) {
      if (workspace.relatedTo) add('Find related tests or source', 'Files', actions.related, undefined, 'filename suggestions spec')
      if (actions.steps.previous) add('Previous workspace file', 'Files', actions.steps.previous)
      if (actions.steps.next) add('Next workspace file', 'Files', actions.steps.next)
      if (actions.pin) add(actions.pin.pinned ? 'Unpin current file' : 'Pin current file', 'Files', actions.pin.toggle, undefined, 'workspace pins')
      add('Check for external changes', 'Files', actions.check, undefined, 'disk status')
      add('Compare with Disk', 'Files', actions.compare, undefined, 'diff external changes')
      if (!source.readOnly) add('Save a Copy', 'Files', actions.copy, undefined, 'save as new file')
    }
    if (source.mode !== 'changing') {
      if (source.mode !== 'locked') add('Enable read-only mode', 'Source', () => source.choose(true), undefined, 'toggle exploration lock readonly')
      if (source.mode === 'locked' || source.mode === 'unknown') add('Enable editing', 'Source', () => source.choose(false), undefined, 'toggle read-only exploration unlock')
    }
  }
  add('Reading settings', 'Settings', actions.reading, undefined, 'font text size default level')
  add('Toggle focus dimming', 'Reading · ' + actions.focus.mode, actions.focus.toggle, undefined, 'settings function method')
  add('Appearance', 'Settings', actions.appearance, undefined, 'theme colors dark light system')
  if (!workspace) return list
  add('Toggle word wrap · ' + (workspace.wrap ? 'On' : 'Off'), 'Reading', workspace.toggleWrap,
    wrapShortcut, 'wrap long lines soft wrapping')
  add(workspace.distractionFree ? 'Exit distraction-free mode' : 'Enter distraction-free mode',
    'Reading', workspace.toggleDistractionFree, undefined, 'distraction free hide toolbar pins')
  if (actions.inReference) return list

  const { editor, toggle, history, symbols, canBack, canForward } = workspace
  add('Toggle notes', 'Panels', () => toggle('notes'), 'F9', 'bookmarks questions')
  if (isTauri()) {
    add('Go to Bookmark', 'Editor', workspace.bookmarks, undefined, 'saved bookmarks in file')
    add('Session history', 'Panels', history, undefined, 'revisions')
    if (actions.steps.history) add('Workspace file history', 'Files', actions.fileHistory, undefined, 'search visited paths')
  }
  add('Find in file', 'Editor', () => editor('find'), modifier + 'F', 'search')
  add('Select next occurrence', 'Editor', () => editor('selectNextOccurrence'), undefined, 'multiple cursors match')
  add('Copy visible selection', 'Editor', () => editor('copyVisibleSelection'), undefined, 'clipboard excerpt')
  add('Copy exact selection including folds', 'Editor', () => editor('copyExactSelection'), undefined, 'clipboard hidden source')
  if (!source.readOnly) {
    if (workspace.edits.undo) add('Undo', 'Editor', () => editor('undo'), modifier + 'Z')
    if (workspace.edits.redo) add('Redo', 'Editor', () => editor('redo'), modifier === '⌘' ? '⇧⌘Z' : 'Ctrl+Y')
    if (workspace.canComplete) add('Show file completions', 'Editor', () => editor('completeSymbol'),
      'Ctrl+Space', 'local symbols autocomplete suggestions')
    if (symbols) add('Toggle comment', 'Editor', () => editor('toggleComment'), undefined, 'uncomment line')
    if (workspace.lines?.up) add('Move line up', 'Editor', () => editor('moveLineUp'))
    if (workspace.lines?.down) add('Move line down', 'Editor', () => editor('moveLineDown'))
    add('Copy line up', 'Editor', () => editor('copyLineUp'), undefined, 'duplicate')
    add('Copy line down', 'Editor', () => editor('copyLineDown'), undefined, 'duplicate')
    add('Indent more', 'Editor', () => editor('indentMore'), undefined, 'increase indentation')
    if (workspace.lines?.outdent) add('Indent less', 'Editor', () => editor('indentLess'), undefined, 'decrease indentation outdent unindent')
  }
  if (canBack) add('Go Back', 'Editor', () => editor('back'), optionModifier + '←', 'previous location')
  if (canForward) add('Go Forward', 'Editor', () => editor('forward'), optionModifier + '→', 'next location')
  if (canBack || canForward) add('Browse jump history', 'Editor', workspace.browseJumps, undefined, 'locations in this file')
  if (symbols) {
    const readingKey = (action: keyof Settings['readingKeys']) => 'F6 ' + workspace.readingKeys[action].toUpperCase()
    add('Go to Symbol', 'Editor', symbols, modifier === '⌘' ? '⇧⌘P' : 'Ctrl+Shift+P', 'declarations in file')
    if (workspace.canExpandSyntax) add('Expand syntax selection', 'Editor', () => editor('expandSyntaxSelection'),
      modifier + 'I', 'select parent grow expression enclosing syntax')
    if (workspace.canInspect) {
      if (workspace.canRevealBlock) add('Reveal current block', 'Editor', () => editor('revealCurrentBlock'),
        undefined, 'unfold show full function method source')
      if (workspace.canSelectBlock) add('Select current block', 'Editor', () => editor('selectCurrentBlock'),
        undefined, 'whole function method folded source')
      if (workspace.canSelectBlockMatches) add('Select matches in current block', 'Editor', () => editor('selectBlockMatches'),
        undefined, 'all occurrences literal selection function method')
      add('Explain', 'Panels', () => toggle('context'), 'F8', 'toggle block context evidence imports')
      add(workspace.fileSummaries ? 'Hide file summaries' : 'Show file summaries', 'Reading',
        workspace.toggleFileSummaries, undefined, 'session functions methods')
      add('Browse block summaries', 'Editor', workspace.browseBlocks, readingKey('browseBlocks'), 'search functions methods digest')
    }
    if (workspace.startWalkthrough) add('Start block walkthrough', 'Panels', workspace.startWalkthrough, undefined, 'context steps source order')
    if (workspace.openDiagram) add('Open block diagram', 'Panels', workspace.openDiagram, undefined, 'context relationships flow callers')
    add('Toggle outline sidebar', 'Panels', () => toggle('outline'), undefined, 'symbols')
    add('Next block', 'Editor', () => editor('nextBlock'), readingKey('nextBlock'))
    add('Previous block', 'Editor', () => editor('previousBlock'), readingKey('previousBlock'))
    add('List syntax issues', 'Editor', workspace.listIssues, undefined, 'parser errors recovery points')
    add('Next syntax issue', 'Editor', () => editor('nextSyntaxIssue'), undefined, 'parse error')
    add('Previous syntax issue', 'Editor', () => editor('previousSyntaxIssue'), undefined, 'parse error')
    add('Toggle fold', 'Editor', () => editor('toggleFold'), 'F6 Space', 'unfold')
    add('Fold all', 'Editor', () => editor('foldAll'))
    add('Symbol outline', 'Reading level 1', () => editor('outline'), readingKey('outline'))
    add('Summary', 'Reading level 2', () => editor('summary'), readingKey('summary'))
    add('Preview', 'Reading level 3', () => editor('preview'), readingKey('preview'))
    add('Source', 'Reading level 4', () => editor('source'), readingKey('source'))
  }
  return list
}

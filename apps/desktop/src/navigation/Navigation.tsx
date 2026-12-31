import { Bookmark, FileSearch, History, Braces } from 'lucide-react'
import { SidebarRail, type RailTools } from './SidebarRail'
import type { FileSteps } from './useFileHistory'
import type { PinCommand } from '../pins/useWorkspacePins'
import type { SourceMode } from '../useSourceMode'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Location } from '../folders/pickFolder'
import { modifier, useFileShortcuts } from '../shortcuts'
import { commands, type FocusCommand, type WorkspaceActions } from './commands'
import { FindInFiles } from '../search/FindInFiles'
import type { OpenMatch } from '../search/search'
import { FileIcon } from './FileIcon'
import { Picker } from './Picker'
import { FilePicker } from './FilePicker'
import { QuickOpen } from './QuickOpen'

type Props = {
  rail?: RailTools
  steps: FileSteps
  pinnedPaths: readonly string[]
  pin?: PinCommand
  managePins?: () => void
  source: SourceMode
  workspace?: WorkspaceActions
  disabled: boolean
  location?: Location
  navigate: (location: Location) => void
  openMatch: OpenMatch
  openFile: (id: string, relativePath: string) => Promise<boolean>
  create: () => void
  open: () => void
  save: () => void
  dirty: boolean
  browse: () => void
  check: () => void
  compare: () => void
  copy: () => void
  focus: FocusCommand
  reading: () => void
  appearance: () => void
}

export function Navigation(props: Props) {
  const [mode, setMode] = useState<'tools' | 'commands' | 'referenceCommands' | 'files' | 'history' | 'related' | 'search' | 'symbols'>()
  const { open, browse, save, disabled, location, navigate, openFile } = props
  const checkBlockCommands = props.workspace?.checkBlockCommands
  useLayoutEffect(() => {
    if (mode !== 'commands' || !checkBlockCommands) return
    checkBlockCommands(true)
    return () => checkBlockCommands(false)
  }, [mode, checkBlockCommands])
  const commandsButton = useRef<HTMLButtonElement>(null)
  const close = () => setMode(undefined)
  const inReference = () => document.activeElement?.closest('[data-reference]')
  function palette() {
    if (disabled) return
    if (document.activeElement === document.body) commandsButton.current?.focus()
    setMode(inReference() ? 'referenceCommands' : 'commands')
  }
  const fileHistory = () => { if (!disabled && props.steps.history) setMode('history') }
  const relatedTo = props.workspace?.relatedTo
  const related = () => { if (!disabled && location && relatedTo) setMode('related') }
  const history = props.steps.history
  const quickHistory = history && props.pinnedPaths.length ? {
    ...history,
    open: (path: string) => history.open(path, props.pinnedPaths.includes(path)),
  } : history
  const quick = () => { if (!disabled) setMode('files') }
  const search = () => { if (!disabled) setMode('search') }
  const workspaceSymbols = () => { if (!disabled) setMode('symbols') }
  useFileShortcuts({ workspaceSymbols, create: props.create, open, save, browse, palette, quick, search,
    workspace: disabled ? undefined : props.workspace })

  return <>
    {props.rail && props.workspace && <SidebarRail {...props.rail} workspace={props.workspace} disabled={disabled}
      search={search} related={relatedTo && location ? related : undefined} more={() => setMode('tools')} />}
    {mode === 'tools' && props.workspace && <Picker title="More tools" compact placeholder="Filter tools" close={close} closeOnSelect
      choices={[
        { icon: <FileSearch aria-hidden />, title: 'Quick Open', shortcut: modifier + 'P', run: quick },
        { icon: <Braces aria-hidden />, title: 'Find Workspace Symbols', shortcut: modifier + 'T', run: workspaceSymbols },
        { icon: <Bookmark aria-hidden />, title: 'Go to Bookmark', run: props.workspace.bookmarks },
        ...(history ? [{ icon: <History aria-hidden />, title: 'Workspace file history', run: fileHistory }] : []),
      ]} />}
    <button ref={commandsButton} type="button" className="command-entry" aria-label="Commands" aria-haspopup="dialog"
      onMouseDown={event => { if (inReference()) event.preventDefault() }}
      aria-keyshortcuts="Control+K Meta+K" data-hint={props.workspace ? 'Commands · ' + modifier + 'K' : undefined}
      title={props.workspace ? undefined : 'Commands (' + modifier + 'K)'} disabled={disabled} onClick={palette}>
      <FileIcon name={props.workspace ? "search" : "command"} />
      <span>{props.workspace ? 'Search' : 'Commands'}</span><kbd>{modifier}K</kbd>
    </button>
    {(mode === 'commands' || mode === 'referenceCommands') && <Picker title="Command palette" placeholder="Search commands"
      close={close} closeOnSelect revealDetail choices={commands({ ...props,
        inReference: mode === 'referenceCommands', quick, fileHistory, related, search, workspaceSymbols, save: props.dirty ? save : undefined })} />}
    {(mode === 'search' || mode === 'symbols') && <FindInFiles symbols={mode === 'symbols'} key={mode + location?.id}
      location={location} navigate={navigate} openMatch={props.openMatch} close={close} />}
    {mode === 'history' && props.steps.history && <FilePicker key={location?.id} files={props.steps.history.files} open={props.steps.history.open}
      title="Workspace file history" placeholder="Search workspace file history" close={close} />}
    {mode === 'related' && location && relatedTo && <QuickOpen key={location.id} relatedTo={relatedTo}
      location={location} navigate={navigate} openFile={openFile} close={close} />}
    {mode === 'files' && <QuickOpen history={quickHistory} location={location} navigate={navigate} openFile={openFile} close={close} />}
  </>
}

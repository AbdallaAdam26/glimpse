import { useState } from 'react'
import type { Location } from '../folders/pickFolder'
import { modifier, useFileShortcuts } from '../shortcuts'
import { commands, type WorkspaceActions } from './commands'
import { Picker } from './Picker'
import { QuickOpen } from './QuickOpen'

type Props = {
  workspace?: WorkspaceActions
  disabled: boolean
  location?: Location
  navigate: (location: Location) => void
  openFile: (id: string, relativePath: string) => Promise<boolean>
  open: () => void
  save: () => void
  dirty: boolean
  browse: () => void
  compare: () => void
  copy: () => void
  reading: () => void
  appearance: () => void
}

export function Navigation(props: Props) {
  const [mode, setMode] = useState<'commands' | 'files'>()
  const { open, browse, save, disabled, location, navigate, openFile } = props
  const close = () => setMode(undefined)
  const palette = () => { if (!disabled) setMode('commands') }
  const quick = () => { if (!disabled) setMode('files') }
  useFileShortcuts(open, save, browse, palette, quick, disabled ? undefined : props.workspace)

  return <>
    <button type="button" className="command-entry" aria-label="Commands" aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K" title={'Commands (' + modifier + 'K)'} disabled={disabled} onClick={palette}>
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 5l5 5-5 5m7 0h7" />
      </svg>
      <span>Commands</span><kbd>{modifier}K</kbd>
    </button>
    {mode === 'commands' && <Picker title="Command palette" placeholder="Search commands"
      close={close} closeOnSelect choices={commands({ ...props, quick, save: props.dirty ? save : undefined })} />}
    {mode === 'files' && <QuickOpen location={location} navigate={navigate} openFile={openFile} close={close} />}
  </>
}

export const mac = navigator.platform.startsWith('Mac')
export const command = mac ? '⌘' : 'Ctrl+'
export const shift = mac ? '⇧' : 'Shift+'

export type Shortcut = 'open-folder' | 'files' | 'text' | 'save' | 'explain' | 'explorer' | 'panel' | 'settings' | 'back' | 'forward'
  | 'close' | 'next-tab' | 'previous-tab' | 'line' | 'commands' | 'symbols' | 'split' | 'terminal' | 'problems' | 'changes' | 'format' | 'save-all'

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>

export function shortcutFor(event: KeyPress, isMac = mac): Shortcut | undefined {
  if (event.ctrlKey && !event.metaKey && !event.altKey && event.code === 'Minus') return event.shiftKey ? 'forward' : 'back'
  if (event.ctrlKey && !event.metaKey && !event.altKey && event.key === 'Tab') return event.shiftKey ? 'previous-tab' : 'next-tab'
  // On a Mac, Control is free for this. Elsewhere it is the usual shortcut anyway.
  if (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'g') return 'line'
  if (event.ctrlKey && !event.metaKey && !event.altKey && event.code === 'Backquote') return 'terminal'
  if (event.ctrlKey && !event.metaKey && !event.altKey && event.shiftKey && event.code === 'KeyG') return 'changes'
  if (event.altKey && event.shiftKey && !event.metaKey && !event.ctrlKey && event.code === 'KeyF') return 'format'
  const primary = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  if (!primary) return
  if (event.altKey) return event.code === 'KeyB' ? 'panel' : event.code === 'KeyS' ? 'save-all' : undefined
  const key = event.key.toLowerCase()
  if (event.shiftKey) return ({ f: 'text', p: 'commands', o: 'symbols', m: 'problems' } as const)[key]
  return ({ o: 'open-folder', p: 'files', s: 'save', w: 'close', e: 'explain', b: 'explorer', ',': 'settings', '\\': 'split' } as const)[key]
}

export const mac = navigator.platform.startsWith('Mac')
export const command = mac ? '⌘' : 'Ctrl+'
export const shift = mac ? '⇧' : 'Shift+'

export type Shortcut = 'open-folder' | 'files' | 'text' | 'save' | 'explain' | 'explorer' | 'panel' | 'settings' | 'back' | 'forward'

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>

export function shortcutFor(event: KeyPress, isMac = mac): Shortcut | undefined {
  if (event.ctrlKey && !event.metaKey && !event.altKey && event.code === 'Minus') return event.shiftKey ? 'forward' : 'back'
  const primary = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  if (!primary) return
  if (event.altKey) return event.code === 'KeyB' ? 'panel' : undefined
  const key = event.key.toLowerCase()
  if (event.shiftKey) return key === 'f' ? 'text' : undefined
  return ({ o: 'open-folder', p: 'files', s: 'save', e: 'explain', b: 'explorer', ',': 'settings' } as const)[key]
}

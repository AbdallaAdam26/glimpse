function shortcutKey(value: string) {
  const keys = value.trim().toLowerCase()
    .replaceAll('⌘', 'cmd+').replaceAll('⇧', 'shift+').replaceAll('⌥', 'alt+')
    .replaceAll('←', 'left').replaceAll('→', 'right')
    .split(/[+\s]+/)
  if (/^f\d{1,2}$/.test(keys[0])) {
    if (keys.length === 1 || (keys.length === 2 && /^([a-z0-9]|space)$/.test(keys[1]))) return keys.join(' ')
    return
  }
  const key = keys.pop()
  if (!keys.length || !key || !/^([a-z0-9]|space|left|right)$/.test(key)) return
  const modifiers = keys.map(token => {
    if (['cmd', 'command', 'ctrl', 'control', 'meta'].includes(token)) return 'primary'
    if (token === 'alt' || token === 'option') return 'alt'
    if (token === 'shift') return 'shift'
  })
  if (modifiers.includes(undefined)) return
  return [...modifiers.sort(), key].join(' ')
}

export function shortcutSearch(query: string) {
  const wanted = shortcutKey(query)
  if (!wanted) return
  return ({ shortcut }: { shortcut?: string }) => {
    if (!shortcut) return false
    const actual = shortcutKey(shortcut)
    return actual === wanted || !!actual?.startsWith(wanted + ' ')
  }
}

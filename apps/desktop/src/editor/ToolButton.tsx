const paths = {
  unfoldAll: 'M5 7l5-4 5 4M5 13l5 4 5-4M3 10h14',
  foldAll: 'M5 3l5 4 5-4M5 17l5-4 5 4M3 10h14',
  find: 'M14 8.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0ZM12.5 12.5 17 17',
  undo: 'M7 4 3 8l4 4M3 8h9a4.5 4.5 0 0 1 0 9h-2',
  redo: 'M13 4l4 4-4 4M17 8H8a4.5 4.5 0 0 0 0 9h2',
}

type Tool = keyof typeof paths
const names = { unfoldAll: 'Unfold all', foldAll: 'Fold all', find: 'Find', undo: 'Undo', redo: 'Redo' }
const mac = /Mac/.test(globalThis.navigator?.platform ?? '')
const hints = mac ? { find: '⌘F', undo: '⌘Z', redo: '⇧⌘Z' } :
  { find: 'Ctrl+F', undo: 'Ctrl+Z', redo: 'Ctrl+Y' }

export function ToolButton({ tool, act, disabled }: {
  tool: Tool
  act: (tool: Tool) => void
  disabled?: boolean
}) {
  const name = names[tool]
  return <button type="button" disabled={disabled} onClick={() => act(tool)}
    aria-label={name} title={tool === 'foldAll' || tool === 'unfoldAll' ? name : name + ' · ' + hints[tool]}>
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[tool]} />
    </svg>
  </button>
}

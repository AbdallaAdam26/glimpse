import {
  ArrowLeft, ArrowRight, ChevronDown, ChevronRight, ChevronUp, Ellipsis, File, FileCode, FilePlus, FolderOpen, FolderPlus, LoaderCircle,
  PanelLeft, PanelRight, Braces, RefreshCw, Save, Search, Settings2, Sparkles, TextSearch, X, type LucideIcon,
  CircleAlert, Columns2, GitBranch, Play, Plus, SquareTerminal, Undo2, ArrowDown, ArrowUp, Files, Command, Replace,
} from 'lucide-react'

const icons = {
  back: ArrowLeft, forward: ArrowRight, down: ChevronDown, up: ChevronUp, right: ChevronRight,
  file: File, code: FileCode, folder: FolderOpen, loading: LoaderCircle, explorer: PanelLeft, panel: PanelRight,
  refresh: RefreshCw, save: Save, search: Search, settings: Settings2, explain: Sparkles, text: TextSearch, close: X,
  part: Braces, more: Ellipsis, 'new-file': FilePlus, 'new-folder': FolderPlus,
  problem: CircleAlert, split: Columns2, branch: GitBranch, run: Play, add: Plus, terminal: SquareTerminal, undo: Undo2, pull: ArrowDown, push: ArrowUp,
  files: Files, commands: Command, replace: Replace,
} satisfies Record<string, LucideIcon>

export type IconName = keyof typeof icons

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  const Glyph = icons[name]
  return <Glyph className={'icon icon-' + name} size={size} strokeWidth={1.6} aria-hidden="true" />
}

const marks: Array<[RegExp, string]> = [
  [/\.[cm]?tsx?$/i, 'TS'],
  [/\.[cm]?jsx?$/i, 'JS'],
  [/\.pyi?$/i, 'PY'],
  [/\.go$/i, 'GO'],
  [/\.java$/i, 'JV'],
  [/\.(?:php|phtml)$/i, 'PH'],
  [/\.[ch]$/i, 'C'],
  [/\.(?:cc|cpp|cxx|hh|hpp|hxx)$/i, 'C+'],
  [/\.rs$/i, 'RS'],
  [/\.(?:jsonc?|ya?ml|toml|lock)$/i, '{}'],
  [/\.(?:sh|bash|zsh)$/i, '$'],
  [/\.(?:css|scss|less)$/i, '#'],
  [/\.html?$/i, '<>'],
  [/\.(?:mdx?|txt)$/i, 'M'],
]

export function FileMark({ name }: { name: string }) {
  const found = marks.find(([pattern]) => pattern.test(name))
  return found
    ? <span className="mark" aria-hidden="true">{found[1]}</span>
    : <span className="mark" aria-hidden="true"><Icon name="file" size={13} /></span>
}

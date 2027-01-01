import {
  ArrowLeft, ArrowRight, ChevronDown, ChevronRight, ChevronUp, CornerDownRight, File, FileCode, FolderOpen, LoaderCircle,
  PanelLeft, PanelRight, Blocks, Braces, Clock, CornerDownLeft, LifeBuoy, LogIn, Play, RefreshCw, Repeat, Save, Search, Settings2, Sparkles, Split, TextSearch, TriangleAlert, X, type LucideIcon,
} from 'lucide-react'

const icons = {
  back: ArrowLeft, forward: ArrowRight, down: ChevronDown, up: ChevronUp, right: ChevronRight, into: CornerDownRight,
  file: File, code: FileCode, folder: FolderOpen, loading: LoaderCircle, explorer: PanelLeft, panel: PanelRight,
  refresh: RefreshCw, save: Save, search: Search, settings: Settings2, explain: Sparkles, text: TextSearch, close: X,
  do: Play, wait: Clock, check: Split, repeat: Repeat, handle: LifeBuoy, end: CornerDownLeft, part: Braces,
  used: LogIn, uses: Blocks, watch: TriangleAlert,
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

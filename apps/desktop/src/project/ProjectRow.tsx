import { Braces, ChevronDown, ChevronRight, FileText, Folder, FolderOpen, Image } from 'lucide-react'
import { EntryName } from '../folders/EntryName'
import { FileTypeIcon } from '../navigation/FileIcon'
import type { Row } from './useProjectTree'

function Icon({ row }: { row: Row }) {
  if (row.directory) return row.expanded ? <FolderOpen /> : <Folder />
  if (/\.json$/i.test(row.name)) return <Braces />
  if (/\.mdx?$/i.test(row.name)) return <FileText />
  if (/\.(png|svg|jpe?g|webp|gif)$/i.test(row.name)) return <Image />
  return <FileTypeIcon name={row.name} />
}

type Props = {
  row: Row; current: boolean; dirty: boolean; indexed: boolean; marker?: string
  activate: (row: Row, target: HTMLButtonElement) => void
  context: (row: Row, target: HTMLButtonElement, x?: number, y?: number) => void
}

export function ProjectRow({ row, current, dirty, indexed, marker, activate, context }: Props) {
  const { level, relativePath, name, expanded } = row
  const folder = relativePath.slice(0, -name.length).replace(/\/$/, '')
  return <li role="none">
    <button role="treeitem" tabIndex={-1} aria-label={indexed ? relativePath : name} aria-level={level} aria-expanded={expanded} aria-current={current ? 'page' : undefined}
      data-path={relativePath} data-hint={name} style={{ paddingLeft: 4 + Math.min(level - 1, 7) * 13 }}
      onClick={event => { event.currentTarget.focus({ preventScroll: true }); activate(row, event.currentTarget) }}
      onContextMenu={event => {
        event.preventDefault()
        context(row, event.currentTarget, event.clientX || undefined, event.clientY || undefined)
      }}
      onKeyDown={event => {
        if (event.key === 'F10' && event.shiftKey) {
          event.preventDefault()
          context(row, event.currentTarget)
        }
      }}>
      {!indexed && <span className="disclosure">{row.directory && (expanded ? <ChevronDown /> : <ChevronRight />)}</span>}
      <Icon row={row} />
      <EntryName name={name} />
      {indexed && folder && <small>{folder}</small>}
      {current && dirty && <i aria-label="Unsaved edits" />}
      {current && marker && <strong title={marker === 'M' ? 'Modified against HEAD' : 'Absent from HEAD'}>{marker}</strong>}
    </button>
  </li>
}

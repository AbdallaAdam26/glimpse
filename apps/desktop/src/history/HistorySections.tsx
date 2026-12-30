import { FileIcon } from '../navigation/FileIcon'

const sections = [
  ['Session history', 'Session', 'history'],
  ['Local revisions', 'Local', 'M6 3h10v11H6zM3 6v11h10'],
  ['Local checkpoint', 'Checkpoint', 'M5 3h10v14l-5-3-5 3z'],
  ['Recovery draft', 'Draft', 'M10 2.5 17 5v4c0 4-3 7-7 9-4-2-7-5-7-9V5zM7 10l2 2 4-4'],
  ['Git', 'Git', 'M5 3v10m0 0a2 2 0 1 0 0 4 2 2 0 1 0 0-4Zm0 0c0-5 10 0 10-6m0 0a2 2 0 1 0 0-4 2 2 0 1 0 0 4'],
] as const

export type Section = typeof sections[number][0]
type Props = { active: Section; pending: boolean; change: (section: Section) => void }

export function HistorySections({ active, pending, change }: Props) {
  return <nav className="history-sections" aria-label="File history">
    {sections.map(([name, short, icon]) =>
      <button key={name} className="action" aria-label={name} title={name} aria-current={active === name ? 'page' : undefined}
        disabled={pending} onClick={() => { if (name !== active) change(name) }}>
        {icon === 'history' ? <FileIcon name="history" /> :
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>}
        <span>{name}</span><span>{short}</span>
      </button>)}
  </nav>
}

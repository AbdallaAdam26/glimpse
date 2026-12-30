import { useEffect, useState } from 'react'
import { workspaceScan } from './workspaceScan'
import { readingGuide } from '../editor/readingGuide'
import type { Entry } from './Directory'
import './guide.css'

type Overview = {
  paths: string[]
  packageMain?: string
  packageModule?: string
  packageExport?: string
  readme: { relativePath: string; text: string } | null
  truncated: boolean
  skipped: number
}

type Props = { id: string; hidden: boolean; activate: (entry: Entry, trigger: HTMLButtonElement) => void }

async function loadGuide(id: string, current: () => boolean) {
  const overview = await workspaceScan<Overview>('workspace_overview', { id }, current)
  if (!current()) return
  const { paths, readme, packageMain, packageModule, packageExport, skipped, truncated } = overview
  const { description, steps } = readingGuide(paths, readme, packageMain, packageModule, packageExport)
  const omitted = skipped ? skipped + (skipped === 1 ? ' entry skipped' : ' entries skipped') : ''
  return {
    description: readme && description ? { text: description, source: readme.relativePath } : undefined,
    steps: steps.filter(step => paths.includes(step.relativePath)).slice(0, 3),
    partial: [truncated && 'Scan limit reached', omitted].filter(Boolean).join(' · '),
  }
}

export function ReadingGuide({ id, hidden, activate }: Props) {
  const [guide, setGuide] = useState<Awaited<ReturnType<typeof loadGuide>> | null>()
  const [expanded, expand] = useState(() => !matchMedia('(max-height: 460px)').matches)

  useEffect(() => {
    let active = true
    loadGuide(id, () => active).then(
      value => { if (active) setGuide(value) },
      () => { if (active) setGuide(null) },
    )
    return () => { active = false }
  }, [id])

  if (guide && !guide.description && !guide.steps.length && !guide.partial) return null
  return <section className="reading-guide" aria-label="Reading guide" hidden={hidden}>
    <button type="button" className="action" aria-label="Reading guide" aria-controls="guide-body"
      aria-expanded={expanded} aria-describedby={guide?.partial ? 'guide-partial' : undefined}
      onClick={() => expand(!expanded)}>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="m4 2 4 4-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Reading guide
      {guide?.partial && <small id="guide-partial">Partial guide</small>}
    </button>
    <div id="guide-body" hidden={!expanded}>
      {guide === undefined ? <div role="status">Checking local files…</div>
        : guide === null ? <div role="status">Guide unavailable. Refresh to try again.</div>
        : <>
          {guide.partial && <div role="status">{guide.partial}</div>}
          {guide.description && <div className="guide-description">
            <bdi>{guide.description.text}</bdi> <span>From <bdi>{guide.description.source}</bdi></span>
          </div>}
          {!!guide.steps.length && <ol aria-label="Suggested reading order">
            {guide.steps.map(({ relativePath, reason }, index) =>
              <li key={relativePath}>
                <button className="action" onClick={event => activate({
                  relativePath, name: relativePath.split('/').at(-1)!, directory: false,
                }, event.currentTarget)}>
                  <span aria-hidden="true">{index + 1}</span>
                  <bdi>{relativePath}</bdi>
                  <span>{reason}</span>
                </button>
              </li>)}
          </ol>}
        </>}
    </div>
  </section>
}

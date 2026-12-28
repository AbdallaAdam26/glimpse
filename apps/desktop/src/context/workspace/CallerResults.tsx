import { ReferenceLink } from '../../reference/ReferenceLink'
import { useState } from 'react'
import type { OpenMatch } from '../../search/search'
import type { Report, Site } from './scan'

type Props = { id: string; python: boolean; report: Report; openMatch: OpenMatch }

function Excerpt({ preview, local, offset }: Site) {
  return <code>{preview.slice(0, offset)}<mark>{local}</mark>{preview.slice(offset + local.length)}</code>
}

export function CallerResults({ id, python, report, openMatch }: Props) {
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const { groups, omissions } = report
  const count = groups.reduce((sum, group) => sum + group.sites.length, 0)

  async function open(site: Site) {
    if (opening) return
    setOpening(true)
    setError('')
    try {
      await openMatch(id, site, site.local)
    } catch (reason) {
      setError('Couldn’t open the caller. ' + String(reason))
    } finally {
      setOpening(false)
    }
  }

  return <>
    <div role="status">
      {count ? count + (count === 1 ? ' verified call' : ' verified calls') : 'No verified calls found.'}
      {python && ' · Sibling .py files only'}
      {omissions.length > 0 && <div className="partial">Partial results · {omissions.join(' · ')}</div>}
    </div>
    {error && <p role="alert">{error}</p>}
    {groups.map(({ relativePath, sites }) => <div key={relativePath} role="group" aria-label={relativePath}>
      <bdi>{relativePath}</bdi>
      {sites.map(site => <div key={site.line + ':' + site.column}>
        <button className="action source-link" aria-disabled={opening} onClick={() => open(site)}
          title={'Open ' + relativePath + ', line ' + site.line + ', column ' + site.column}>
          <Excerpt {...site} /><small>L{site.line}:{site.column}</small>
        </button>
        <ReferenceLink destination={{ kind: 'caller', relativePath, local: site.local, line: site.line,
          column: site.column, specifier: site.specifier, exported: site.exported }} />
      </div>)}
    </div>)}
  </>
}

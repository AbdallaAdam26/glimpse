import type { Connections, Link } from './connections'
import { list } from './local'
import type { Picture } from './picture'
import { Prose } from './Prose'

const most = 5

/** Where this code sits: what calls it joins from above, and what it relies on branches off below. */
export function FitMap({ name, takes, connections, picture, follow }: {
  name: string; takes: string[]; connections: Connections | null; picture: Picture | undefined; follow: (link: Link) => void
}) {
  const { usedBy = [], uses = [], searching } = connections ?? {}
  if (!usedBy.length && !uses.length) return null
  const tones = picture?.tones ?? {}
  const given = takes.slice(0, 4)
  const handed = given.map(item => tones[item]).find(Boolean)
  const lookup = picture?.kind === 'scene' ? picture.lookup : undefined
  const stations = (links: Link[], side: 'used' | 'uses') => <>
    {links.slice(0, most).map((link, index) => {
      const back = side === 'uses' && lookup?.by === link.name ? lookup.result : undefined
      const content = <><span className="link-name">{link.inside ?? link.name}</span>
        <span className="link-detail">{link.inside ? link.name : link.detail}</span></>
      return <li key={side + index} className="station" data-side={side} data-tone={back ? tones[back] : side === 'used' ? handed : undefined}>
        {link.line !== undefined || link.relativePath
          ? <button type="button" onClick={() => follow(link)}
              title={[link.relativePath, link.excerpt].filter(Boolean).join('\n') || undefined}>{content}</button>
          : <span className="outside">{content}</span>}
        {back && <p><Prose text={'gives back `' + back + '`'} tones={tones} /></p>}
      </li>
    })}
    {links.length > most && <li className="station more" data-side={side}>and {links.length - most} more</li>}
  </>
  return <section className="fit" aria-labelledby="fit-title">
    <h3 id="fit-title">Where it fits</h3>
    <ol>
      {stations(usedBy, 'used')}
      <li className="station here" data-first={!usedBy.length || undefined} data-last={!uses.length || undefined} data-tone={usedBy.length ? handed : undefined}>
        {usedBy.length > 0 && given.length > 0 && <p><Prose text={'hands it ' + list(given.map(item => '`' + item + '`'))} tones={tones} /></p>}
        <span className="outside"><span className="link-name">{name}</span><span className="link-detail">You are here</span></span>
      </li>
      {stations(uses, 'uses')}
    </ol>
    {!searching && usedBy.length > 0 && <p className="examples">If you change this, check what’s above it.</p>}
  </section>
}

import { useState, type CSSProperties, type ReactNode } from 'react'
import type { Lines } from '../code/highlight'
import { exampleKeys, gap, holds, scaleFor, shown } from './example'
import type { Case, Comparison, Picture, Row, Scene, Tone, Tracks } from './picture'
import { Prose } from './Prose'

type Reach = { jump: (line: number) => void; hover: (lines: Lines | null) => void; row: (line: number) => string | undefined }
type Tones = Record<string, Tone>

const at = (share: number) => ({ '--at': share * 100 + '%' }) as CSSProperties
const last = (path: string) => path.split('.').at(-1)!

/** Words beside the picture. They light up their line, and go to it. */
function Say({ line, reach, className, children }: { line: number; reach: Reach; className?: string; children: ReactNode }) {
  const row = reach.row(line)
  const lines = { from: line, to: line }
  return <div className={className ? 'say ' + className : 'say'}>
    <button type="button" className="stop-button" title={'Go to line ' + line} onClick={() => reach.jump(line)}
      onPointerEnter={() => reach.hover(lines)} onPointerLeave={() => reach.hover(null)}
      onFocus={() => reach.hover(lines)} onBlur={() => reach.hover(null)}>{children}</button>
    {row && <p className="source-row"><span>{line}</span><code>{row}</code></p>}
  </div>
}

function Name({ name, tones }: { name: string; tones: Tones }) {
  return <b className="thing" data-tone={Object.hasOwn(tones, name) ? tones[name] : undefined}>{name}</b>
}

const plain: Record<string, string> = { 'answers yes': 'Yes', 'answers no': 'No', 'answers nothing': 'Nothing' }

function Outcome({ text, why, tones }: { text: string; why?: string; tones: Tones }) {
  return <p className="outcome" role="status">
    {plain[text] ? <strong>{plain[text]}</strong> : <span className="result"><Prose text={text[0].toUpperCase() + text.slice(1) + '.'} tones={tones} /></span>}
    {why && <span><Prose text={why} tones={tones} /></span>}
  </p>
}

function question({ left, operator, right, time }: Comparison) {
  const words = time ? { '>': 'later than', '<': 'earlier than', '>=': 'at or after', '<=': 'at or before' }
    : { '>': 'more than', '<': 'less than', '>=': 'at least', '<=': 'at most' }
  return 'Is `' + left + '` ' + words[operator as '>'] + ' `' + right + '`?'
}

function Axis({ compare, tones, value, onMove }: { compare: Comparison; tones: Tones; value: number; onMove: (value: number) => void }) {
  const { min, max, step, still } = scaleFor(compare)
  const share = (number: number) => (number - min) / (max - min)
  const moving = compare.moves === 'left' ? compare.left : compare.right
  const other = compare.moves === 'left' ? compare.right : compare.left
  const numbered = compare.time || compare.fixed !== undefined
  const below = holds(compare, still - (max - min) / 4, still)
  const label = last(moving) + (numbered ? ' ' + shown(value, compare.time) : '')
  return <div className="axis" style={at(share(still))} data-tone={tones[other]}>
    <div className="bands"><i data-good={below || undefined} /><i data-good={!below || undefined} /></div>
    <span className="still"><Name name={other} tones={tones} /></span>
    {numbered && <div className="ticks">{[0, .25, .5, .75, 1].map(part => <span key={part}>{shown(min + (max - min) * part, compare.time)}</span>)}</div>}
    <div className="moving" style={at(share(value))} data-tone={tones[moving]} data-far={share(value) > .6 || undefined}><span>{label}</span></div>
    <input type="range" min={min} max={max} step={step} value={value} aria-label={moving}
      aria-valuetext={numbered ? shown(value, compare.time) : undefined} onChange={event => onMove(Number(event.target.value))} />
  </div>
}

function ScenePicture({ scene, tones, reach }: { scene: Scene; tones: Tones; reach: Reach }) {
  const { lookup, object, compare, cases, end } = scene
  const [chosen, choose] = useState<Case>()
  const [value, move] = useState(() => compare ? scaleFor(compare).start : 0)
  const keys = lookup && exampleKeys(lookup)
  const lost = chosen?.at === 'lookup'
  const field = object?.fields.find(item => item.compared)
  const scale = compare && scaleFor(compare)
  const still = scale ? (scale.still - scale.min) / (scale.max - scale.min) : 0
  const sample = compare && scale ? shown(scale.still, compare.time) : ''
  // The value drops straight down onto the line, when it's the one that stays put.
  const linked = !!compare && !chosen && !!field && [field.alias, lookup?.result + '.' + field.name].includes(compare.moves === 'left' ? compare.right : compare.left)
  const holding = compare && scale ? holds(compare, value, scale.still) : true
  const reads = object?.fields.map(item => '`' + item.name + '`').join(', ')

  return <div className="scene">
    {cases.length > 0 && <div className="cases" role="group" aria-label="Try it when">
      <span>Try it when</span>
      <button type="button" aria-pressed={!chosen} onClick={() => choose(undefined)}>it works</button>
      {cases.map(item => <button key={item.line} type="button" aria-pressed={chosen === item} onClick={() => choose(item)}>
        {item.label.replaceAll('`', '')}</button>)}
    </div>}

    {lookup && keys && <div className="stage">
      <Say line={lookup.line} reach={reach}>
        <Prose text={(lookup.by ? '`' + last(lookup.by) + '` looks' : 'Looks') + ' for ' + (lookup.literal ? '“' + lookup.key + '”' : '`' + lookup.key + '`') + ' in `' + last(lookup.list) + '`.'} tones={tones} />
      </Say>
      <div className="wanted" data-tone={tones[lookup.key] ?? 1} data-lost={lost || undefined}><b>{keys.found}</b><i /></div>
      <div className="table" aria-hidden="true">
        <p>{last(lookup.list)}</p>
        {keys.others.map(key => <div key={key}><span>{key}</span><i /></div>)}
        {lost ? <div><span>{keys.found.slice(0, 2)}640</span><i /></div>
          : <div className="hit" data-tone={tones[lookup.key] ?? 1}><span>{keys.found}</span><i data-tone={tones[lookup.result]} /></div>}
      </div>
    </div>}

    <div className="lower" style={at(still)}>
      {lookup && object && <div className="stage">
        <Say line={object.line} reach={reach}>
          {lost ? 'Nothing comes back.' : <Prose text={reads ? 'Opens `' + object.name + '` and reads ' + reads + '.' : 'Takes out `' + object.name + '`.'} tones={tones} />}
        </Say>
        <div className="object" data-tone={tones[object.name]} data-lost={lost || undefined}>
          <p>{lost ? 'nothing' : object.name}</p>
          {!lost && object.fields.map(item => {
            const gone = chosen?.field === item.name
            return <div key={item.name} data-linked={item === field || undefined}><span>{item.name}</span>
              {gone ? <em>{chosen.wrong ?? 'missing'}</em> : item === field && !chosen ? <b data-tone={tones[item.alias ?? '']}>{sample}</b> : <i />}</div>
          })}
          {chosen?.at === 'object' && !chosen.field && <div><em>{chosen.wrong}</em></div>}
        </div>
      </div>}
      {compare && !chosen && <div className="compare">
        <Say line={compare.line} reach={reach} className={linked ? 'beside' : undefined}>
          <Prose text={question(compare) + ' Drag `' + (compare.moves === 'left' ? compare.left : compare.right) + '` to see.'} tones={tones} />
        </Say>
        {linked && <i className="drop" data-tone={tones[field?.alias ?? '']} style={{ '--row': object!.fields.indexOf(field!) } as CSSProperties} />}
        <Axis compare={compare} tones={tones} value={value} onMove={move} />
      </div>}
    </div>

    {chosen ? <Outcome text={chosen.text} why={'because ' + chosen.label} tones={tones} />
      : compare && scale ? <Outcome text={holding ? compare.yes : compare.no} why={'because ' + gap(compare, value, scale.still)} tones={tones} />
        : <Outcome text={end.text} tones={tones} />}
  </div>
}

function Track({ row, gates, label, tone, into, tones, reach }: {
  row: Row; gates: number; label?: string; tone?: Tone; into?: Tone; tones: Tones; reach: Reach
}) {
  const share = row.ends === 'through' || row.stop >= gates ? 1 : (row.stop + 1) / (gates + 1)
  return <li className="track" data-ends={row.ends}>
    {label && <span className="turn">{label}</span>}
    <div className="line" style={at(share)} data-tone={tone} aria-hidden="true">
      <i className="run" />
      {Array.from({ length: gates }, (_, gate) => gate < row.stop && <i key={gate} className="gate" style={at((gate + 1) / (gates + 1))} />)}
      <i className="finish" data-tone={row.ends === 'through' ? into ?? tone : tone} />
    </div>
    {row.text && <Say line={row.line} reach={reach}><Prose text={row.text} tones={tones} /></Say>}
  </li>
}

function TracksPicture({ tracks, tones, reach }: { tracks: Tracks; tones: Tones; reach: Reach }) {
  const { rows, gates, loop, end } = tracks
  const [done, step] = useState(rows.length)
  if (!loop) return <ol className="tracks" aria-label="Ways this can go">
    {rows.map((row, index) => <Track key={index} row={row} gates={gates} tone={row.about ? tones[row.about] : undefined} tones={tones} reach={reach} />)}
  </ol>
  const over = done === rows.length
  return <div className="loop">
    <Say line={loop.line} reach={reach}>
      <Prose text={(loop.before ? loop.before[0].toUpperCase() + loop.before.slice(1) + '. Then takes' : 'Takes') + ' one ' + (loop.named ? '`' + loop.item + '`' : 'item') + ' at a time' + (loop.list ? ' from `' + loop.list + '`' : '') + '.'} tones={tones} />
    </Say>
    <ol className="tracks" aria-label="Turns of the loop">
      {rows.slice(0, done).map((row, index) => <Track key={index} label={loop.item + ' ' + (index + 1)} gates={gates} tone={tones[loop.item]}
        into={loop.into ? tones[loop.into] : undefined} tones={tones} reach={reach}
        row={rows.findIndex(other => other.text === row.text) < index ? { ...row, text: '' } : row} />)}
    </ol>
    <button type="button" className="text-button" onClick={() => step(over ? 1 : done + 1)}>{over ? 'Go through it one at a time' : 'Next ' + loop.item}</button>
    {over && end && <div className="ending"><Say line={end.line} reach={reach}>
      <Prose text={'At the end, ' + end.text[0].toLowerCase() + end.text.slice(1)} tones={tones} /></Say></div>}
  </div>
}

export function PictureView({ picture, text, deep, jump, hover }: {
  picture: Picture; text: string; deep: boolean; jump: Reach['jump']; hover: Reach['hover']
}) {
  const rows = deep ? text.split(/\r\n?|\n/) : []
  const reach = { jump, hover, row: (line: number) => rows[line - 1]?.trim().slice(0, 160) }
  return <div className="picture" role="group" aria-label="What happens">
    {picture.kind === 'scene' ? <ScenePicture scene={picture} tones={picture.tones} reach={reach} />
      : <TracksPicture tracks={picture} tones={picture.tones} reach={reach} />}
    {(picture.kind === 'scene' || picture.loop) && <p className="examples">Names come from your code. Values are examples.</p>}
  </div>
}

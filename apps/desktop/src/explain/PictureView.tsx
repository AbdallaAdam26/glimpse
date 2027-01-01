import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Lines } from '../code/highlight'
import { Arrow, Portrait, Stamp, Stamped, Ticket, type Mood } from './drawings'
import { exampleKeys, gap, holds, scaleFor, shown, triesFor } from './example'
import { a, sentence, type Comparison, type Picture, type Scene, type Tone, type Tracks } from './picture'
import { Prose } from './Prose'
import { cast, isPerson, question, spoken, status, thingFor } from './story'

type Tones = Record<string, Tone>
type Reach = { jump: (line: number) => void; hover: (lines: Lines | null) => void; row: (line: number) => string | undefined; tones: Tones }

const at = (share: number) => ({ '--at': share * 100 + '%' }) as CSSProperties
const last = (path: string) => path.split('.').at(-1)!
const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/** Lights up the lines something came from. */
function lights(line: number, { hover }: Reach) {
  const lines = { from: line, to: line }
  return { onPointerEnter: () => hover(lines), onPointerLeave: () => hover(null), onFocus: () => hover(lines), onBlur: () => hover(null) }
}

/** The exact line, for In-depth. */
function Source({ line, reach }: { line: number; reach: Reach }) {
  const row = reach.row(line)
  return row ? <button type="button" className="source-row" title={'Go to line ' + line} onClick={() => reach.jump(line)} {...lights(line, reach)}>
    <span>{line}</span><code>{row}</code></button> : null
}

function Part({ title, tones, children }: { title: string; tones: Tones; children: ReactNode }) {
  return <section className="step"><h3><Prose text={title} tones={tones} /></h3>{children}</section>
}

const brief: Record<string, string> = { 'answers yes': 'Yes', 'answers no': 'No', 'answers nothing': 'Nothing' }

/** The result, on a card of its own. */
function Result({ text, mood, line, reach }: { text: string; mood: Mood; line: number; reach: Reach }) {
  return <div role="status"><button type="button" className="card" title={'Go to line ' + line} onClick={() => reach.jump(line)} {...lights(line, reach)}>
    <Stamp mood={mood} /><span><Prose text={brief[text] ? 'The answer is ' + brief[text].toLowerCase() + '.' : sentence(text)} tones={reach.tones} /></span>
  </button></div>
}

function Line({ compare, value, onMove, tones }: { compare: Comparison; value: number; onMove: (value: number) => void; tones: Tones }) {
  const { min, max, step, still } = scaleFor(compare)
  const share = (number: number) => (number - min) / (max - min)
  const moving = compare.moves === 'left' ? compare.left : compare.right
  const other = compare.moves === 'left' ? compare.right : compare.left
  const same = Math.abs(value - still) < step / 2
  const close = !same && Math.abs(share(value) - share(still)) < .28
  const [low, high] = [Math.min(value, still), Math.max(value, still)].map(share)
  const label = (number: number, name: string) => <div className="label" data-side={close ? share(number) === low ? 'before' : 'after' : undefined}
    style={at(share(number))}>{name !== shown(number, compare.time) && <span data-tone={tones[name]}>{last(name)}</span>}<b>{shown(number, compare.time)}</b></div>
  return <div className="ruler">
    <p role="status"><Prose text={capital(gap(compare, value, still)) + ', so it ' + (holds(compare, value, still) ? compare.yes : compare.no) + '.'} tones={tones} /></p>
    <div className="track">
      <i className="ticks" /><i className="span" style={{ left: low * 100 + '%', width: (high - low) * 100 + '%' }} />
      {!same && <i className="dot still" style={at(share(still))} />}<i className="dot" style={at(share(value))} />
      <input type="range" min={min} max={max} step={step} value={value} aria-label={moving} aria-valuetext={shown(value, compare.time)}
        onChange={event => onMove(Number(event.target.value))} />
    </div>
    <div className="labels">{same
      ? <div className="label" style={at(share(still))}><span>Both</span><b>{shown(still, compare.time)}</b></div>
      : <>{label(value, moving)}{label(still, other)}</>}</div>
  </div>
}

function Compared({ compare, reach }: { compare: Comparison; reach: Reach }) {
  const { tones } = reach
  const { still, start, step } = scaleFor(compare)
  const [value, move] = useState(start)
  const numbered = compare.fixed !== undefined
  const names = [compare.left, compare.right]
  const ends = (amount: number) => holds(compare, amount, still) ? compare.yes : compare.no
  const said = (text: string) => brief[text] ?? sentence(text).slice(0, -1)
  return <>
    <Source line={compare.line} reach={reach} />
    <Line compare={compare} value={value} onMove={move} tones={tones} />
    <div className="table" role="group" aria-label="Try a value">
      <div><span>{last(names[0])}</span>{!numbered && <span>{last(names[1])}</span>}<span>Answer</span></div>
      {triesFor(compare).map(amount => {
        const [left, right] = compare.moves === 'left' ? [amount, still] : [still, amount]
        return <button key={amount} type="button" aria-pressed={Math.abs(amount - value) < step / 2} onClick={() => move(amount)}>
          <span>{shown(numbered && compare.moves === 'right' ? right : left, compare.time)}</span>{!numbered && <span>{shown(right, compare.time)}</span>}
          <span><Prose text={said(ends(amount))} tones={tones} /></span>
        </button>
      })}
    </div>
    <p className="note"><Prose tones={tones} text={'When they’re exactly the same, it ' + ends(still) + '.'} /></p>
  </>
}

function SceneView({ scene, reach }: { scene: Scene; reach: Reach }) {
  const { lookup, object, compare, cases, end } = scene
  const { tones } = reach
  const [failed, fail] = useState(-1)
  const broken = cases[failed]
  const field = object?.fields.find(item => item.compared)
  const kept = compare && field && [field.alias, lookup?.result + '.' + field.name].includes(compare.moves === 'left' ? compare.right : compare.left)
  const exits = [...new Set(cases.map(item => item.text))]
  const asks = compare && question(compare)
  return <>
    {lookup && <Part title={'Find the ' + spoken(lookup.result)} tones={tones}>
      <button type="button" className="flow" title={'Go to line ' + lookup.line} onClick={() => reach.jump(lookup.line)} {...lights(lookup.line, reach)}>
        <span className="chip" data-tone={tones[lookup.key]}><Ticket /><b>{exampleKeys(lookup).found}</b></span><Arrow />
        <span className="chip">{reach.row(lookup.line) && lookup.by ? <code>{last(lookup.by)}</code> : <>Look in {spoken(last(lookup.list))}</>}</span><Arrow />
        <span className="chip" data-tone={tones[lookup.result]} data-gone={broken?.at === 'lookup' || undefined}>
          {broken?.at === 'lookup' ? 'Nothing' : <b>{lookup.result}</b>}
          {kept && compare && !broken && <small>{shown(scaleFor(compare).still, compare.time)}</small>}</span>
      </button>
      <Source line={lookup.line} reach={reach} />
    </Part>}

    {cases.length > 0 && object && <Part title={'Check the ' + spoken(object.name)} tones={tones}>
      <ul className="checks">{cases.map((item, index) => <li key={index} data-after={broken && index > failed || undefined}>
        <button type="button" aria-pressed={index === failed} title="See what happens if this fails"
          onClick={() => fail(index === failed ? -1 : index)} {...lights(item.line, reach)}>
          <Stamp mood={index === failed ? 'failed' : broken && index > failed ? 'skip' : 'good'} />
          <span><Prose text={index === failed ? capital(item.label) : item.good} tones={tones} /></span>
        </button>
        <Source line={item.line} reach={reach} />
      </li>)}</ul>
      <p className="note"><Prose tones={tones} text={broken ? 'The checks stop here. Press it again to go back.'
        : (cases.length === 1 ? 'If not, it ' + exits[0] : exits.length === 1 ? 'If any check fails, it ' + exits[0] : 'Each check can end things early') +
          '. Press a check to see it fail.'} /></p>
    </Part>}

    {broken ? <Part title="What comes back" tones={tones}>
      <Result text={broken.text} mood={/^stops with an error/.test(broken.text) ? 'failed' : 'out'} line={broken.line} reach={reach} /></Part>
      : compare && asks ? <Part title={'Is ' + asks.join(' ') + '?'} tones={tones}><Compared compare={compare} reach={reach} /></Part>
        : <Part title="What comes back" tones={tones}><Result text={end.text} mood="good" line={end.line} reach={reach} /><Source line={end.line} reach={reach} /></Part>}
  </>
}

/** Numbered rows joined by a line. */
function Trace({ label, rows, reach, current, onPick }: {
  label: string; reach: Reach; current?: number; onPick?: (index: number) => void
  rows: Array<{ drawing: ReactNode; title: string; text: string; line: number }>
}) {
  return <ol className="trace" aria-label={label}>{rows.map(({ drawing, title, text, line }, index) => <li key={index} data-current={index === current || undefined}>
    <button type="button" title={'Go to line ' + line} onClick={() => { onPick?.(index); reach.jump(line) }} {...lights(line, reach)}>
      <span className="num">{index + 1}</span>{drawing}
      <span className="said"><strong><Prose text={title} tones={reach.tones} /></strong><span><Prose text={text} tones={reach.tones} /></span></span>
    </button>
    <Source line={line} reach={reach} />
  </li>)}</ol>
}

function LoopView({ tracks, loop, reach }: { tracks: Tracks; loop: NonNullable<Tracks['loop']>; reach: Reach }) {
  const { tones } = reach
  const [person, follow] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  // With a single way through, a second turn shows that it happens again.
  const rows = tracks.rows.length > 1 ? tracks.rows : [tracks.rows[0], tracks.rows[0]]
  const people = loop.named && isPerson(loop.item)
  const thing = thingFor(tracks)
  const names = rows.map((_, index) => people ? cast[index] : capital(spoken(loop.item)) + ' ' + (index + 1))
  const through = rows.flatMap((row, index) => row.ends === 'through' ? [index] : [])
  const halts = rows.some(row => row.halts)
  const list = loop.into && last(loop.into)
  const pick = (index: number) => {
    follow(index)
    root.current?.querySelectorAll('.trace > li')[index]?.scrollIntoView({ block: 'nearest' })
  }
  return <div className="steps" ref={root}>
    {people && rows.length > 1 && <Part title={'Choose ' + a(spoken(loop.item)) + ' to follow'} tones={tones}>
      <div className="people">{names.map((name, index) => <button key={name} type="button" aria-pressed={index === person} onClick={() => pick(index)}>
        <Portrait index={index} />{name}</button>)}</div>
    </Part>}
    <Part title="Follow each turn" tones={tones}>
      {loop.before && <p className="note before"><Prose text={'First, it ' + loop.before + '.'} tones={tones} /></p>}
      <Trace label="Turns of the loop" reach={reach} current={people ? person : undefined} onPick={people ? follow : undefined} rows={rows.map((row, index) => ({
        drawing: <Stamped thing={thing} mood={row.ends === 'failed' ? 'failed' : row.ends === 'left' ? row.halts ? 'out' : 'skip' : 'good'} />,
        title: names[index] + ' · ' + status(row), line: row.line,
        text: row.when ? capital(row.when) + ', so it ' + row.does + '.' : sentence(row.does),
      }))} />
    </Part>
    {(list || tracks.end) && <Part title={list ? (people ? 'Who' : 'What') + ' ends up in `' + list + '`?' : 'What comes back'} tones={tones}>
      {list ? <>
        {through.map(index => <div key={index} className="card">{people ? <Portrait index={index} /> : <Stamped thing={thing} mood="good" />}
          <strong>{names[index]}</strong><small>{status(rows[index])}</small><Stamp mood="good" /></div>)}
        {tracks.end && <p className="note"><Prose text={(halts ? 'If nothing ends it early, it ' : 'At the end, it ') + tracks.end.text + '.'} tones={tones} /></p>}
      </> : tracks.end && <Result text={tracks.end.text} mood="good" line={tracks.end.line} reach={reach} />}
      {tracks.end && <Source line={tracks.end.line} reach={reach} />}
    </Part>}
  </div>
}

function ChecksView({ tracks, reach }: { tracks: Tracks; reach: Reach }) {
  const rest = tracks.rows.at(-1)!
  const checks = tracks.rows.slice(0, -1)
  const caught = checks.every(row => row.when === 'something goes wrong')
  return <>
    <Part title={caught ? 'Be ready for it to fail' : checks.length === 1 ? 'Make one check' : 'Check these in order'} tones={reach.tones}>
      <Trace label="Ways this can go" reach={reach} rows={checks.map(row => ({
        drawing: <Stamp mood={row.ends === 'failed' ? 'failed' : 'out'} />, title: 'If ' + row.when, text: sentence(row.does), line: row.line,
      }))} />
    </Part>
    <Part title={caught ? 'If nothing goes wrong' : checks.length === 1 ? 'If it doesn’t apply' : 'If none of them apply'} tones={reach.tones}>
      <Result text={rest.does} mood={rest.ends === 'failed' ? 'failed' : 'good'} line={rest.line} reach={reach} />
      <Source line={rest.line} reach={reach} />
    </Part>
  </>
}

export function PictureView({ picture, text, deep, jump, hover }: {
  picture: Picture; text: string; deep: boolean; jump: Reach['jump']; hover: Reach['hover']
}) {
  const rows = deep ? text.split(/\r\n?|\n/) : []
  const reach = { jump, hover, tones: picture.tones, row: (line: number) => rows[line - 1]?.trim().slice(0, 160) }
  const loop = picture.kind === 'tracks' ? picture.loop : undefined
  return <div className="picture steps" role="group" aria-label="What happens">
    {picture.kind === 'scene' ? <SceneView scene={picture} reach={reach} />
      : loop ? <LoopView tracks={picture} loop={loop} reach={reach} /> : <ChecksView tracks={picture} reach={reach} />}
    {(picture.kind === 'scene' || loop) && <p className="examples">{loop && isPerson(loop.item) && loop.named
      ? 'The people are examples. Everything else comes from your code.' : 'The values are examples. Everything else comes from your code.'}</p>}
  </div>
}

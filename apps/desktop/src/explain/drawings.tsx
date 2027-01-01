import type { ReactNode } from 'react'
import type { Thing } from './story'

/** Small line drawings with the same round 1.6 stroke as the toolbar icons. */
function Drawing({ box, className, children }: { box: string; className?: string; children: ReactNode }) {
  return <svg className={className ? 'drawing ' + className : 'drawing'} viewBox={'0 0 ' + box} aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">{children}</svg>
}

export type Mood = 'good' | 'failed' | 'skip' | 'out'
const moods: Record<Mood, string> = { good: 'M8 12l2.6 2.6L16 9', failed: 'M9 9l6 6m0-6-6 6', skip: 'M8 12h8', out: 'M8 12h8m-3.5-3.5L16 12l-3.5 3.5' }

function Seal({ mood }: { mood: Mood }) {
  return <><circle cx="12" cy="12" r="9" className="wash" /><path d={moods[mood]} /></>
}

export function Stamp({ mood }: { mood: Mood }) {
  return <Drawing box="24 24" className="stamp"><Seal mood={mood} /></Drawing>
}

export function Arrow() {
  return <Drawing box="24 24" className="arrow"><path d="M3 12h18m-6-6 6 6-6 6" /></Drawing>
}

export function Ticket() {
  return <Drawing box="24 24" className="ticket">
    <path className="wash" d="M4 5h16q2 0 2 2v3a2 2 0 0 0 0 4v3q0 2-2 2H4q-2 0-2-2v-3a2 2 0 0 0 0-4V7q0-2 2-2Z" /><path d="M15 5v2m0 4v2m0 4v2" />
  </Drawing>
}

/** Each outline leaves its lower right corner open for the stamp. */
const things: Record<Thing, [string, string]> = {
  mail: ['M19 28H6Q2 28 2 24V8Q2 4 6 4H31Q35 4 35 8V14', 'M3 6L16 16Q18.5 18 21 16L34 6M4 26L13 18'],
  page: ['M19 31H11Q8 31 8 28V6Q8 3 11 3H24L32 11V14', 'M24 3V11H32M13 14H21M13 20H18'],
  box: ['M19 30L17 31L4 25V10L17 4L31 10V14', 'M4 10L17 16L31 10M17 16V31M10.5 7L24 13'],
  ticket: ['M19 27H6Q3 27 3 24V20A3.5 3.5 0 0 0 3 13V9Q3 6 6 6H30Q33 6 33 9V14', 'M24 6V9M9 13H17M9 19H14'],
  date: ['M19 31H7Q4 31 4 28V10Q4 7 7 7H29Q32 7 32 10V14', 'M4 14H19M11 3.5V9M25 3.5V9M10 20H12M10 25H12'],
  person: ['M19 31H4Q4 21 17 20', 'M10.5 11A6.5 6.5 0 1 0 23.5 11A6.5 6.5 0 1 0 10.5 11'],
  card: ['M19 28H7Q4 28 4 25V9Q4 6 7 6H29Q32 6 32 9V14', 'M10 13H20M10 19H15'],
}

export function Stamped({ thing, mood }: { thing: Thing; mood: Mood }) {
  const [outline, detail] = things[thing]
  return <Drawing box="44 36" className="stamped">
    <path className="wash" d={outline} /><path d={detail} /><g transform="translate(20 13)"><Seal mood={mood} /></g>
  </Drawing>
}

const shoulders = 'M9 58Q10 50 23 48L24 44Q32 48 40 44L41 48Q54 50 55 58M23 48Q32 54 41 48'
/** Six faces that differ by outline, so they read without color. */
const faces: ReactNode[] = [
  <><path className="shade" d="M17 19C9 9 23 3 27 12M18 43C6 33 13 11 30 12C48 10 54 27 46 42L40 44L44 26Q34 25 29 19Q26 26 20 28L24 43Z" />
    <path d="M20 28Q20 43 32 44Q43 43 44 26M23 24Q20 31 16 31M35 17Q39 21 44 21M28 37Q32 40 36 37" /><path className="wash" d={shoulders} /></>,
  <><path className="shade" d="M17 30Q11 27 15 21C10 15 18 10 22 13Q24 5 32 10Q39 5 42 13Q51 11 49 20Q54 24 47 30L44 22Q39 24 36 20Q32 25 27 21Q24 25 20 23Z" />
    <path d="M18 31Q21 45 32 45Q43 45 46 31M24 15q2 3 6 1M29 38q3 2 6 0M25 43v4l7 5 7-5v-4" />
    <circle cx="25.5" cy="30" r="5.5" /><circle cx="38.5" cy="30" r="5.5" /><path d="M31 29h2" />
    <path className="wash" d="M8 58Q9 51 20 49L25 46L32 52L39 46L44 49Q55 51 56 58M20 49L24 56L32 52L40 56L44 49" /></>,
  <><path className="shade" d="M16 20C17 3 47 3 48 20M17 19Q32 16 47 19Q50 19 50 22V26Q32 23 14 26V22Q14 19 17 19Z" />
    <path d="M17 26Q18 47 32 47Q46 47 47 26M27 17L28 12M35 17L34 12" />
    <path className="shade" d="M18 32Q22 42 32 43Q42 42 46 32Q43 47 32 47Q21 47 18 32Z" /><path d="M28 36q4 3 8 0" />
    <path className="wash" d="M8 58Q10 52 19 51L23 46Q32 53 41 46L45 51Q54 52 56 58M19 51Q32 60 45 51" /></>,
  <><path className="shade" d="M15 48Q11 9 32 9Q53 9 49 48L43 45V27Q34 26 29 18Q26 25 21 27V45Z" />
    <path d="M21 27Q20 44 32 44Q44 44 43 27M28 37Q32 40 36 37" /><path className="wash" d={shoulders} /></>,
  <><path className="shade" d="M19 27V18Q19 10 27 10L41 8Q47 11 45 19V27Q42 19 35 19H28Q21 20 19 27Z" />
    <path d="M19 27Q19 45 32 45Q45 45 45 27M29 38H35" /><path className="wash" d="M8 58Q10 51 23 49V44Q32 50 41 44V49Q54 51 56 58M23 49Q32 57 41 49" /></>,
  <><path className="shade" d="M25 12A7 6 0 1 1 39 12M18 29Q16 11 32 11Q48 11 46 29Q41 19 32 19Q23 19 18 29Z" />
    <path d="M18 29Q20 45 32 45Q44 45 46 29M28 37Q32 40 36 37" /><circle cx="17" cy="35" r="1.6" /><circle cx="47" cy="35" r="1.6" />
    <path className="wash" d={shoulders} /></>,
]

export function Portrait({ index }: { index: number }) {
  return <Drawing box="64 64" className="portrait">{faces[index % faces.length]}<path strokeWidth="2.5" d="M26 30v1m12-1v1" /></Drawing>
}

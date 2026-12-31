import { useState } from 'react'
import { Glyph } from '../ui/Glyph'
import { compare, type ExampleModel } from './exampleModel'
import './example.css'

export { exampleFor, type ExampleModel } from './exampleModel'

type Props = { model: ExampleModel; jump: (line: number) => void }
const time = (minutes: number) => minutes === 60 ? '13:00' : '12:' + String(minutes).padStart(2, '0')

function Indicator({ pass }: { pass?: boolean }) {
  return <span className="example-indicator" data-pass={pass}>
    {pass !== undefined && <Glyph name={pass ? 'check' : 'close'} size={12} />}
  </span>
}

export function Example({ model, jump }: Props) {
  return <Simulation key={JSON.stringify(model)} model={model} jump={jump} />
}

function Simulation({ model, jump }: Props) {
  const expiry = model.kind === 'expiry'
  const [present, setPresent] = useState(true)
  const limit = expiry ? 30 : typeof model.right === 'number' ? model.right : 50
  const span = expiry ? 30 : 50
  const start = limit - Math.floor(span / 2)
  const [value, setValue] = useState(start)
  const pass = present && compare(expiry ? '<' : model.operator, value, limit)
  const result = !expiry ? 'Returns ' + pass : !present ? 'No session found' :
    !pass ? 'Session expired' : 'Valid for ' + (limit - value) + (value === 29 ? ' more minute' : ' more minutes')
  const valueLabel = expiry ? 'Current time' : model.left
  const format = expiry ? time : String
  const checks = expiry ? [
    { text: present ? 'Session found' : 'No session found', pass: present, line: model.lines[0], end: model.lines[1] },
    { text: present ? 'Expiry is a number' : 'Expiry check skipped', pass: present || undefined, line: model.lines[1]+1, end: model.lines[2] },
    { text: !present ? 'Comparison skipped' : time(value) + (pass ? ' is before ' : value === 30 ? ' equals ' : ' is after ') + '12:30',
      pass: present ? pass : undefined, line: model.lines[3], end: model.lines[3] },
  ] : [{ text: value + ' ' + model.operator + ' ' + limit, pass, line: model.lines[0], end: model.lines[0] }]
  return <div className="explain-example" role="group" aria-label="Simulated example">
    <div className="example-checks">
      <b>{expiry ? 'Validation example' : 'Comparison example'}</b>
      {checks.map(({text, pass, line, end}, index) =>
        <button type="button" key={index} className="action" onClick={() => jump(Math.min(line,end))}>
          <Indicator pass={pass} />{text}<small>L{Math.min(line,end)}{end > line && '–' + end}</small>
        </button>)}
    </div>
    <div className="example-card">
      <div><b>Try an example</b>
        <button type="button" className="action" aria-label="Reset example" title="Reset example"
          onClick={() => { setPresent(true); setValue(start) }}><Glyph name="refresh" size={15} /></button>
      </div>
      {expiry && <div className="example-option">Session present
        <button type="button" role="switch" aria-label="Session present" aria-checked={present} onClick={() => setPresent(!present)} />
      </div>}
      <div className="example-values">
        <div>{valueLabel}<strong>{format(value)}</strong></div>
        <div>{expiry ? 'Expires at' : typeof model.right === 'number' ? 'Threshold' : model.right}
          <strong>{present ? format(limit) : '—'}</strong></div>
      </div>
      <div className="example-range" data-reverse={!expiry && model.operator.startsWith('>')}>
        <input type="range" min={limit-span} max={limit+span} value={value} disabled={!present}
          aria-label={valueLabel} aria-valuetext={format(value)} onChange={event => setValue(event.target.valueAsNumber)} />
      </div>
      <div><small>{format(limit-span)}</small><small>{format(limit+span)}</small></div>
      <div role="status"><Indicator pass={pass} />{result}</div>
    </div>
  </div>
}

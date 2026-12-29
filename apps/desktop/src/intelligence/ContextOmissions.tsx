import { useId } from 'react'
import './contextOmissions.css'

type Props = {
  lines: number[]
  omitted: ReadonlySet<number>
  change: (next: Set<number>) => void
}

export function ContextOmissions({ lines, omitted, change }: Props) {
  const hint = useId()
  if (!lines.length || lines.some(line => !Number.isSafeInteger(line) || line < 1)) return null

  function toggle(line: number, checked: boolean) {
    const next = new Set(omitted)
    if (checked) next.add(line)
    else next.delete(line)
    change(next)
  }

  return <fieldset className="context-omissions" aria-describedby={hint}>
    <legend>Omit from copy</legend>
    <div id={hint}>
      Checked lines become [omitted] in the preview and copy only.
      If a credential value starts on a separate line, that line is omitted too.
      Local checks may miss sensitive text, including on later lines.
    </div>
    <div className="omission-lines">
      {lines.map(line => <label key={line}>
        <input type="checkbox" aria-label={'Omit preview line ' + line} checked={omitted.has(line)}
          onChange={event => toggle(line, event.currentTarget.checked)} />
        Preview line {line}
      </label>)}
    </div>
  </fieldset>
}

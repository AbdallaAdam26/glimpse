import { Fragment, useLayoutEffect, useState } from 'react'
import { defaultReadingKeys, isReadingKeys, type ReadingKeys } from './editor/readingKeys'
import { keyActions, keyLabels, sameKeys } from './readingKeyLabels'
import './readingKeys.css'

type Props = { keys: ReadingKeys; apply: (keys: ReadingKeys) => void }

export function ReadingKeyControls({ keys, apply }: Props) {
  const [draft, setDraft] = useState(keys)
  const [edited, setEdited] = useState<keyof ReadingKeys>()
  const valid = isReadingKeys(draft)
  const values = Object.values(draft)
  const invalid = keyActions.filter(action => {
    const value = draft[action]
    return !/^[a-z0-9]$/.test(value) || values.indexOf(value) !== values.lastIndexOf(value)
  })
  const error = edited && invalid.includes(edited) ? edited : invalid[0]

  useLayoutEffect(() => {
    if (error && error === edited) document.getElementById('key-error')?.scrollIntoView({ block: 'nearest' })
  }, [error, edited])

  return <div className="reading-keys" role="group" aria-label="F6 shortcuts">
    <p id="key-help">Use a different lowercase letter (a–z) or digit for each action. Arrows, Space and Escape stay fixed.</p>
    {keyActions.map(action => <Fragment key={action}>
      <label>{keyLabels[action]}
        <input type="text" aria-label={keyLabels[action] + ' key'} autoCapitalize="none" autoComplete="off"
          autoCorrect="off" spellCheck={false} value={draft[action]} aria-invalid={invalid.includes(action)}
          aria-describedby={error === action ? 'key-error' : 'key-help'} onFocus={event => event.target.select()}
          onChange={event => {
            setEdited(action)
            setDraft({ ...draft, [action]: event.target.value })
          }} />
      </label>
      {error === action && <p id="key-error" role="alert">{/^[a-z0-9]$/.test(draft[action])
        ? 'Each action needs a different key.' : 'Enter one lowercase letter or digit per action.'}</p>}
    </Fragment>)}
    <div>
      <button className="action" disabled={sameKeys(draft) && sameKeys(keys)}
        onClick={() => {
          setDraft(defaultReadingKeys)
          if (!sameKeys(keys)) apply(defaultReadingKeys)
        }}>Reset keys</button>
      <button className="action" disabled={!valid || sameKeys(draft, keys)} onClick={() => apply(draft)}>Apply keys</button>
    </div>
  </div>
}

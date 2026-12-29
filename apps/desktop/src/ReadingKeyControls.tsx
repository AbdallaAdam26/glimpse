import { useState } from 'react'
import { defaultReadingKeys, isReadingKeys, type ReadingKeys } from './editor/readingKeys'
import { keyActions, keyLabels, sameKeys } from './readingKeyLabels'
import './readingKeys.css'

type Props = { keys: ReadingKeys; apply: (keys: ReadingKeys) => void }

export function ReadingKeyControls({ keys, apply }: Props) {
  const [draft, setDraft] = useState(keys)
  const valid = isReadingKeys(draft)
  const values = Object.values(draft)
  const malformed = values.some(value => !/^[a-z0-9]$/.test(value))

  return <div className="reading-keys" role="group" aria-label="F6 shortcuts">
    <p id="key-help">Use a different lowercase letter (a–z) or digit for each action. Arrows, Space and Escape stay fixed.</p>
    {keyActions.map(action => {
      const value = draft[action]
      const invalid = !/^[a-z0-9]$/.test(value) || values.indexOf(value) !== values.lastIndexOf(value)
      return <label key={action}>{keyLabels[action]}
        <input type="text" aria-label={keyLabels[action] + ' key'} autoCapitalize="none" autoComplete="off"
          autoCorrect="off" spellCheck={false} value={value} aria-invalid={invalid}
          aria-describedby={invalid ? 'key-error' : 'key-help'} onFocus={event => event.target.select()}
          onChange={event => setDraft({ ...draft, [action]: event.target.value })} />
      </label>
    })}
    {!valid && <p id="key-error" role="alert">{malformed
      ? 'Enter one lowercase letter or digit per action.' : 'Each action needs a different key.'}</p>}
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

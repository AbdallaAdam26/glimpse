import { useId, useRef, useState } from 'react'
import { FileIcon } from '../navigation/FileIcon'
import { GoDisclosure } from './GoDisclosure'
import { validKey, type ConnectionInput } from './goSession'

type Props = {
  route: ConnectionInput['route']
  choose: (route: ConnectionInput['route']) => void
  connect: (input: ConnectionInput) => void
}

export function GoConnect({ route, choose, connect }: Props) {
  const name = useId()
  return <>
    <div className="go-routes" role="radiogroup" aria-label="Connection method">
      {(['direct', 'cli'] as const).map(method => <label key={method}>
        <input type="radio" name={name} checked={route === method} onChange={() => choose(method)} />
        <FileIcon name={method === 'cli' ? 'command' : 'lock'} />
        {method === 'cli' ? 'Local CLI' : 'Console API'}
      </label>)}
    </div>
    <ConnectForm key={route} cli={route === 'cli'} connect={connect} />
  </>
}

function ConnectForm({ cli, connect }: { cli: boolean; connect: Props['connect'] }) {
  const input = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const [approved, setApproved] = useState(false)
  const [archive, setArchive] = useState(false)
  const [valid, setValid] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const ready = approved && (cli ? archive : valid)

  function submit() {
    if (!ready) return
    if (cli) return connect({ route: 'cli' })
    const field = input.current
    if (!field || !validKey(field.value)) return
    const key = field.value
    field.value = ''
    connect({ route: 'direct', key })
  }

  return <>
    <p>{cli ? 'Uses your OpenCode sign-in. No key needed. Connect checks only for the local CLI.'
      : 'Checks models and usage at opencode.ai. No source is sent.'}</p>
    {!cli && <label className="go-key">Console key <span>Session only</span>
      <input ref={input} type="password" autoComplete="off" autoCapitalize="off" spellCheck={false}
        onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest' })}
        aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined} onInput={event => {
          const value = event.currentTarget.value
          const allowed = validKey(value)
          setValid(allowed)
          setInvalid(!!value && !allowed)
        }} />
    </label>}
    {invalid && <div role="alert" id={errorId}>Check the key for spaces or invalid characters.</div>}
    <GoDisclosure cli={cli} />
    <div className="go-approval">
      {cli && <label className="go-consent">
        <input type="checkbox" checked={archive} onChange={event => setArchive(event.currentTarget.checked)} />
        I accept local transcript retention.
      </label>}
      <label className="go-consent">
        <input type="checkbox" checked={approved} onChange={event => setApproved(event.currentTarget.checked)} />
        I understand extra charges may apply.
      </label>
      <button className="action go-primary" type="button" onClick={submit} disabled={!ready}>{cli ? 'Connect local CLI' : 'Connect'}</button>
    </div>
  </>
}

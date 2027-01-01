import { useEffect, useRef, useState } from 'react'

/** Names something right where it stands in the list. It stays open until the name works or the reader gives up. */
export function NameField({ label, initial, onName, onCancel }: {
  label: string; initial: string; onName: (name: string) => Promise<string | undefined>; onCancel: () => void
}) {
  const field = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    const input = field.current!
    input.focus()
    // The ending usually stays, so only the name in front of it is selected.
    const dot = initial.lastIndexOf('.')
    input.setSelectionRange(0, dot > 0 ? dot : initial.length)
    input.scrollIntoView({ block: 'nearest' })
  }, [])

  async function finish(accept: boolean) {
    if (done.current) return
    const name = field.current!.value.trim()
    done.current = true
    if (!accept || !name || name === initial) return onCancel()
    const problem = await onName(name)
    if (!problem) return
    done.current = false
    setError(problem)
    field.current?.focus()
  }

  return <span className="name-field">
    <input ref={field} aria-label={label} aria-invalid={!!error} defaultValue={initial} spellCheck={false} autoCapitalize="off" autoComplete="off"
      onClick={event => event.stopPropagation()} onChange={() => setError(undefined)}
      onBlur={() => void finish(!error)}
      onKeyDown={event => {
        event.stopPropagation()
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Enter') void finish(true)
        else if (event.key === 'Escape') void finish(false)
      }} />
    {error && <small role="alert">{error}</small>}
  </span>
}

import type { Settings } from './palette'

type Props = {
  value: Settings['mode']
  disabled: boolean
  change: (mode: Settings['mode']) => void
}

export function ColorMode({ value, disabled, change }: Props) {
  return <div className="studio-mode" role="group" aria-label="Color mode" onKeyDown={event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const index = buttons.indexOf(event.target as HTMLButtonElement)
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    buttons[(index + step + buttons.length) % buttons.length].focus()
  }}>
    {(['dark', 'light', 'system'] as const).map(mode =>
      <button key={mode} aria-pressed={value === mode} disabled={disabled}
        onClick={() => { if (mode !== value) change(mode) }}>
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16">
          {mode === 'light' ? <><circle cx="8" cy="8" r="3" /><path d="M8 1v1m0 12v1M1 8h1m12 0h1M3 3l1 1m8 8 1 1M3 13l1-1m8-8 1-1" /></>
            : <path d={mode === 'dark' ? 'M13.7 10A6 6 0 0 1 6 2.3 6 6 0 1 0 13.7 10Z' : 'M1.5 2.5h13v9h-13zM8 12v2m-3 0h6'} />}
        </svg>
        {mode[0].toUpperCase() + mode.slice(1)}
      </button>)}
  </div>
}

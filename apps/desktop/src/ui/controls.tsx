import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Icon, type IconName } from './icons'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>

export function Button({ primary, icon, children, ...props }: ButtonProps & { primary?: boolean; icon?: IconName }) {
  return <button type="button" className={primary ? 'button primary' : 'button'} {...props}>
    {icon && <Icon name={icon} size={15} />}{children}
  </button>
}

export function IconButton({ icon, label, shortcut, ...props }: ButtonProps & { icon: IconName; label: string; shortcut?: string }) {
  return <button type="button" className="icon-button" aria-label={label}
    title={shortcut ? label + ' (' + shortcut + ')' : label} {...props}>
    <Icon name={icon} />
  </button>
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: ReadonlyArray<{ value: T; label: string }>; onChange: (value: T) => void
}) {
  return <div className="segmented" role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={option.value === value}
      onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>
}

export function Switch({ checked, onChange, label, detail }: {
  checked: boolean; onChange: (checked: boolean) => void; label: string; detail?: string
}) {
  return <label className="switch-row">
    <span><strong>{label}</strong>{detail && <small>{detail}</small>}</span>
    <input type="checkbox" role="switch" checked={checked} onChange={event => onChange(event.target.checked)} />
  </label>
}

export function Dialog({ label, className, onClose, children }: {
  label: string; className: string; onClose: () => void; children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    const before = document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={dialog} className={className} aria-label={label}
    onCancel={event => { event.preventDefault(); onClose() }}
    onPointerDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="dialog-body">{children}</div>
  </dialog>
}

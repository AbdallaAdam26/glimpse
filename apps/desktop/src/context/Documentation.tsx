import { revealFirst } from '../revealFirst'
import { useRef } from 'react'

export function Documentation({ text, summary }: { text: string; summary?: string }) {
  const heading = useRef<HTMLElement>(null)
  const body = <p className="documentation">{text}</p>
  if (text.trim() !== summary && text.length <= 160 && text.split(/\r\n?|\n/, 4).length < 4) return body

  return <details className="block-docs" onKeyDown={event => {
    if (event.key !== 'Escape' || !event.currentTarget.open || event.nativeEvent.isComposing) return
    event.stopPropagation()
    event.preventDefault()
    event.currentTarget.open = false
    heading.current?.focus()
  }}>
    <summary onClick={revealFirst} ref={heading}>Documentation</summary>
    {body}
  </details>
}

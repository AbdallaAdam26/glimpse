import { useLayoutEffect, useRef, useState } from 'react'
import { Glyph } from '../ui/Glyph'

type Page = 'Connections' | 'Source evidence'

export function useExplainPage(scope: string, enabled: boolean, walkthrough: number, detailed: boolean, evidenceRequested: boolean) {
  const [active, setActive] = useState<Page>()
  const section = useRef<HTMLElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const scroll = useRef(0)
  const page = enabled && !detailed ? active : undefined

  useLayoutEffect(() => {
    setActive(undefined)
    scroll.current = 0
    opener.current = null
  }, [scope, enabled, walkthrough])

  useLayoutEffect(() => {
    if (enabled && evidenceRequested) setActive('Source evidence')
  }, [enabled, evidenceRequested, scope])

  useLayoutEffect(() => {
    if (section.current) section.current.scrollTop = page ? 0 : scroll.current
    if (!page && opener.current?.isConnected) opener.current.focus({ preventScroll: true })
  }, [page])

  const back = () => setActive(undefined)
  const buttons = enabled && !detailed && <>
    {(['Connections', 'Source evidence'] as const).map(label =>
      <button key={label} className="action explain-view" aria-label={label} title={label}
        aria-pressed={page === label} onClick={event => {
          if (!page) scroll.current = section.current?.scrollTop ?? 0
          opener.current = event.currentTarget
          setActive(page === label ? undefined : label)
        }}>
        <Glyph name={label === 'Connections' ? 'connection' : 'evidence'} size={15} />
      </button>)}
  </>
  return { page, section, back, buttons }
}

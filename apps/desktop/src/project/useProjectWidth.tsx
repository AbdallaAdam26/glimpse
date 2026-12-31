import { useEffect, useState } from 'react'

const clamp = (value: number) => Math.max(180, Math.min(420, value))

export function useProjectWidth() {
  const [custom, setCustom] = useState(() => Number(localStorage.getItem('project.width')) || 0)
  const [viewport, setViewport] = useState(innerWidth)
  useEffect(() => {
    const resize = () => setViewport(innerWidth)
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  useEffect(() => {
    if (custom) localStorage.setItem('project.width', String(custom))
    else localStorage.removeItem('project.width')
  }, [custom])
  const overlay = viewport < 800
  const drawer = viewport < 600
  const width = drawer ? Math.min(320, viewport - 36) : clamp(custom || (viewport >= 1100 ? 240 : 210))
  const handle = !drawer && <div role="separator" aria-orientation="vertical" tabIndex={0} aria-label="Project width"
    aria-valuemin={180} aria-valuemax={420} aria-valuenow={width} title="Drag to resize · Double-click to reset"
    onDoubleClick={() => setCustom(0)}
    onPointerDown={event => {
      if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event => {
      const el = event.currentTarget
      if (el.hasPointerCapture(event.pointerId)) setCustom(clamp(Math.round(event.clientX - el.parentElement!.getBoundingClientRect().left)))
    }}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft') setCustom(clamp(width - 10))
      else if (event.key === 'ArrowRight') setCustom(clamp(width + 10))
      else if (event.key === 'Enter') setCustom(0)
      else return
      event.preventDefault()
      event.stopPropagation()
    }} />
  return { width, overlay, handle }
}

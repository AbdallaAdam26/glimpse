import { useLayoutEffect, useRef, useState } from 'react'

function arrow(origin: DOMRect, caller: DOMRect, target: DOMRect) {
  const y = caller.top - origin.top + caller.height / 2
  if (caller.right > target.left) {
    const x = target.left - origin.left + 16
    const end = target.top - origin.top - 5
    return `M${caller.left - origin.left} ${y} H${x + 8} q-8 0 -8 8 V${end} m-4 -4 l4 4 4 -4`
  }
  const start = caller.right - origin.left
  const x = target.left - origin.left - 5
  const end = target.top - origin.top + target.height / 2
  const mid = (start + x) / 2
  const radius = Math.min(8, Math.abs(end - y) / 2)
  const bend = Math.sign(end - y) * radius
  return `M${start} ${y} H${mid - radius} q${radius} 0 ${radius} ${bend}
    V${end - bend} q0 ${bend} ${radius} ${bend} H${x} m-4 -4 l4 4 -4 4`
}

export function IncomingEdges({ selected }: { selected: number }) {
  const svg = useRef<SVGSVGElement>(null)
  const [paths, setPaths] = useState<string[]>([])
  useLayoutEffect(() => {
    const canvas = svg.current!
    const graph = canvas.parentElement!
    const nodes = Array.from(graph.querySelectorAll('.relation-node'))
    const target = nodes.pop()!
    function measure() {
      const origin = canvas.getBoundingClientRect()
      const end = target.getBoundingClientRect()
      setPaths(nodes.map(node => arrow(origin, node.getBoundingClientRect(), end)))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(graph)
    graph.querySelectorAll('.relation-item, .relation-node').forEach(node => observer.observe(node))
    measure()
    return () => observer.disconnect()
  }, [])

  return <svg ref={svg} aria-hidden="true" className="relation-edges">
    {paths.map((path, index) => <path key={index} d={path} />)}
    {paths[selected] && <path className="chosen" d={paths[selected]} />}
  </svg>
}

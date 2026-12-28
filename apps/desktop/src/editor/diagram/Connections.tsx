import { useLayoutEffect, useRef, useState } from 'react'

function connector(origin: DOMRect, root: DOMRect, node: DOMRect) {
  const x = node.left - origin.left - 5
  const y = node.top - origin.top + node.height / 2
  const tip = `H${x} m-4 -4 l4 4 -4 4`
  if (node.left < root.right) {
    const left = root.left - origin.left + 16
    return `M${left} ${root.bottom - origin.top} V${y - 8} q0 8 8 8 ${tip}`
  }
  const right = root.right - origin.left
  const start = root.top - origin.top + root.height / 2
  const middle = (right + x) / 2
  const radius = Math.min(8, Math.abs(y - start) / 2)
  const bend = Math.sign(y - start) * radius
  return `M${right} ${start} H${middle - radius} q${radius} 0 ${radius} ${bend}
    V${y - bend} q0 ${bend} ${radius} ${bend} ${tip}`
}

export function Connections({ selected }: { selected: number | null }) {
  const svg = useRef<SVGSVGElement>(null)
  const [paths, setPaths] = useState<string[]>([])

  useLayoutEffect(() => {
    const canvas = svg.current!
    const graph = canvas.parentElement!
    const [root, ...nodes] = graph.querySelectorAll<HTMLButtonElement>('.relation-node')
    function measure() {
      const origin = canvas.getBoundingClientRect()
      const source = root.getBoundingClientRect()
      setPaths(nodes.map(node => connector(origin, source, node.getBoundingClientRect())))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(graph)
    for (const element of graph.querySelectorAll('.relation-item, .relation-node')) observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [])

  return <svg ref={svg} aria-hidden="true" className="relation-edges">
    {paths.map((path, index) => <path key={index} d={path} />)}
    {selected !== null && selected > 0 && <path className="chosen" d={paths[selected - 1]} />}
  </svg>
}

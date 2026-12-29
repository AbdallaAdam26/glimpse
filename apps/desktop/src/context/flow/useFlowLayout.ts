import { useLayoutEffect, type RefObject } from 'react'

function horizontal(route: HTMLElement, source: Element, target: Element, fork: boolean) {
  const rect = route.getBoundingClientRect()
  const from = source.getBoundingClientRect()
  const to = target.getBoundingClientRect()
  const start = from.right - rect.left
  const end = to.left - rect.left - 5
  const split = fork ? (route.classList.contains('yes') ? -10 : 10) : 0
  const y = from.top + from.height / 2 - rect.top + split
  const finish = to.top + to.height / 2 - rect.top
  const turn = start + (end - start) * (split * (finish - y) < 0 ? 0.31 : 0.16)
  const radius = Math.min(10, Math.abs(finish - y) / 2)
  const bend = Math.sign(finish - y) * radius
  const path = `M${start} ${y} H${turn - radius} q${radius} 0 ${radius} ${bend}
    V${finish - bend} q0 ${bend} ${radius} ${bend} H${end}`
  route.querySelector('.flow-curve')!.setAttribute('d', path)
  route.style.setProperty('--route-y', finish + 'px')
}

export function useFlowLayout(graph: RefObject<HTMLElement | null>, simple: boolean) {
  useLayoutEffect(() => {
    const panel = graph.current!
    const frame = panel.closest<HTMLElement>('#context')!
    const tree = panel.querySelector<HTMLElement>('.flow-tree')!
    const routes = Array.from(tree.querySelectorAll<HTMLElement>('.flow-route'))
    let width = panel.clientWidth
    let height = panel.clientHeight
    function measure() {
      const compact = simple && panel.clientWidth < 640 && frame.clientHeight < 440
      panel.toggleAttribute('data-overview', compact)
      const fork = tree.dataset.layout === 'fork'
      for (const route of routes) {
        const across = getComputedStyle(route).getPropertyValue('--across').trim() === '1'
        route.toggleAttribute('data-across', across)
        if (!across) continue
        const source = route.parentElement!.querySelector('.flow-condition button')!
        const target = document.getElementById(route.querySelector('button')!.getAttribute('aria-describedby')!)
        if (target) horizontal(route, source, target, fork)
      }
      const focused = document.activeElement
      if ((width !== panel.clientWidth || height !== panel.clientHeight) && focused && tree.contains(focused)) {
        focused.scrollIntoView({ block: 'nearest' })
      }
      width = panel.clientWidth
      height = panel.clientHeight
    }
    const observer = new ResizeObserver(measure)
    if (simple) observer.observe(frame)
    observer.observe(panel)
    observer.observe(tree)
    tree.querySelectorAll('.flow-route, .flow-node').forEach(node => observer.observe(node))
    measure()
    return () => observer.disconnect()
  }, [graph, simple])
}

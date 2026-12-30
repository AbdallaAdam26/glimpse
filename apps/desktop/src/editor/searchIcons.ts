const actions = [
  ['next', 'Next match · Enter', 'M9 3v12m-5-5 5 5 5-5'],
  ['prev', 'Previous match · Shift+Enter', 'M9 15V3M4 8l5-5 5 5'],
  ['select', 'Select all matches', 'M3 3h12v4H3zM3 11h12v4H3z'],
  ['close', 'Close search · Esc', 'm4 4 10 10M14 4 4 14'],
]

export function searchIcons(panel: Element) {
  for (const [name, symbol] of [['case', 'Aa'], ['re', '.*'], ['word', 'ab']]) {
    const input = panel.querySelector<HTMLInputElement>('input[name=' + name + ']')
    const label = input?.closest('label')
    if (!input || !label) continue
    label.title = label.textContent ?? ''
    input.setAttribute('aria-label', label.title)
    const icon = document.createElement('span')
    icon.setAttribute('aria-hidden', 'true')
    icon.textContent = symbol
    label.replaceChildren(input, icon)
  }
  for (const [name, title, d] of actions) {
    const button = panel.querySelector<HTMLButtonElement>('button[name=' + name + ']')
    if (!button) continue
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const path = document.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('d', d)
    svg.setAttribute('viewBox', '0 0 18 18')
    svg.setAttribute('aria-hidden', 'true')
    svg.append(path)
    button.addEventListener('click', () => button.focus({ preventScroll: true }), true)
    button.title = title
    button.setAttribute('aria-label', title.split(' · ')[0])
    button.replaceChildren(svg)
  }
}

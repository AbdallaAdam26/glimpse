import { shortcutSearch } from './shortcutSearch'

export type Choice = {
  icon?: import('react').ReactNode
  id?: string
  location?: string
  point?: number
  title: string
  detail?: string
  shortcut?: string
  keywords?: string
  path?: string
  run: () => void
  onShiftEnter?: () => void
}

function score(choice: Choice, term: string) {
  const name = choice.title.toLowerCase()
  const path = choice.path?.toLowerCase()
  if (term === path || term === name) return 0
  if (path && name.includes('.') && name.slice(0, name.lastIndexOf('.')) === term) return 1
  if (name.startsWith(term)) return 2
  if (path?.startsWith(term)) return 3
  if (name.includes(term)) return 4
  const text = path ?? [name, choice.detail, choice.keywords, choice.shortcut, choice.location].join(' ').toLowerCase()
  if (text.includes(term)) return 5
  if (term.includes(' ')) return term.split(/\s+/).every(word => text.includes(word)) ? 6 : Infinity
  if (!path || term.length < 2) return Infinity
  let cursor = 0
  for (const char of term) {
    const index = path.indexOf(char, cursor)
    if (index < 0) return Infinity
    cursor = index + char.length
  }
  return 7
}

export function ranked(choices: Choice[], query: string) {
  const exact = query.trim()
  const term = exact.toLowerCase().replaceAll('\\', '/')
  if (!term) return choices
  const shortcut = shortcutSearch(term)
  if (shortcut && choices.some(choice => choice.shortcut)) return choices.filter(shortcut)
  return choices.map(choice => ({ choice, score: choice.location && choice.title === exact ? -1 : score(choice, term) }))
    .filter(item => Number.isFinite(item.score))
    .sort((a, b) => a.score - b.score || (a.choice.path?.length ?? 0) - (b.choice.path?.length ?? 0))
    .map(item => item.choice)
}

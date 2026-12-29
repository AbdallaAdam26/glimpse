import { defaultReadingKeys, type ReadingKeys } from './editor/readingKeys'

export const keyLabels = {
  outline: 'Outline',
  summary: 'Summary',
  preview: 'Preview',
  source: 'Source',
  nextBlock: 'Next block',
  previousBlock: 'Previous block',
  browseBlocks: 'Browse block summaries',
} satisfies Record<keyof ReadingKeys, string>

export const keyActions = Object.keys(keyLabels) as (keyof ReadingKeys)[]

export function sameKeys(keys: ReadingKeys, other = defaultReadingKeys) {
  return keyActions.every(action => keys[action] === other[action])
}

export function keySummary(keys: ReadingKeys) {
  return sameKeys(keys) ? 'Default' : keyActions.map(action => keyLabels[action] + ' ' + keys[action].toUpperCase()).join(' · ')
}

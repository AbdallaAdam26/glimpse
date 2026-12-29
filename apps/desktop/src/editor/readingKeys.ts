export const defaultReadingKeys = {
  outline: '1', summary: '2', preview: '3', source: '4',
  nextBlock: 'j', previousBlock: 'k', browseBlocks: 'b',
}

export type ReadingKeys = typeof defaultReadingKeys

const actions = Object.keys(defaultReadingKeys) as (keyof ReadingKeys)[]

export function isReadingKeys(value: unknown): value is ReadingKeys {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== actions.length) return false
  const used = new Set<string>()
  for (const action of actions) {
    const key = Object.getOwnPropertyDescriptor(value, action)?.value
    if (typeof key !== 'string' || !/^[a-z0-9]$/.test(key) || used.has(key)) return false
    used.add(key)
  }
  return true
}

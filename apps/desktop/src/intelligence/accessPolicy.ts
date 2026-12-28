const names = { chatgpt: 'ChatGPT', claude: 'Claude', opencode: 'OpenCode' } as const
const labels = { disabled: 'Disabled', unsupported: 'Unsupported' } as const

type Provider = { id: keyof typeof names; status: keyof typeof labels }

function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function provider(value: unknown): value is Provider {
  if (!record(value, ['id', 'status'])) return false
  if (value.id === 'chatgpt') return value.status === 'disabled'
  return (value.id === 'claude' || value.id === 'opencode') && value.status === 'unsupported'
}

export function accessPolicy(reply: unknown) {
  if (!record(reply, ['providers']) || !Array.isArray(reply.providers) || reply.providers.length !== 3) return null
  const rows = []
  const seen = new Set<string>()
  for (const item of reply.providers) {
    if (!provider(item) || seen.has(item.id)) return null
    seen.add(item.id)
    rows.push({ name: names[item.id], status: labels[item.status] })
  }
  return rows
}

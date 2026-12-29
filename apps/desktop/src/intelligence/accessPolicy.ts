const providers = [
  { id: 'chatgpt', name: 'ChatGPT', status: 'disabled' },
  { id: 'claude', name: 'Claude', status: 'unsupported' },
  { id: 'opencode', name: 'OpenCode ACP', status: 'unsupported' },
  { id: 'opencode-go', name: 'OpenCode Go', status: 'disabled' },
] as const
const labels = { disabled: 'Disabled', unsupported: 'Unsupported' } as const

function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

export function accessPolicy(reply: unknown) {
  if (!record(reply, ['providers']) || !Array.isArray(reply.providers) ||
      reply.providers.length !== providers.length) return null
  const rows = []
  for (const [index, expected] of providers.entries()) {
    const item = reply.providers[index]
    if (!record(item, ['id', 'status']) || item.id !== expected.id || item.status !== expected.status) return null
    rows.push({ name: expected.name, status: expected.id === 'opencode-go' ? 'Manual approval required' : labels[expected.status] })
  }
  return rows
}

const encoder = new TextEncoder()

export function contextBudget(source: string, limitKiB: 0 | 8 | 32 | 128) {
  const bytes = encoder.encode(source).byteLength
  if (limitKiB === 0) return { bytes, limitBytes: 0, overBytes: 0, allowed: true }
  if (limitKiB !== 8 && limitKiB !== 32 && limitKiB !== 128) {
    return { bytes, limitBytes: 0, overBytes: bytes, allowed: false }
  }
  const limitBytes = limitKiB * 1024
  const overBytes = Math.max(0, bytes - limitBytes)
  return { bytes, limitBytes, overBytes, allowed: overBytes === 0 }
}

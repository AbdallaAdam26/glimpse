export const sourceExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/i
export const identifier = /^[a-zA-Z_$][\w$]{0,127}$/

export function sourcePath(path: string) {
  if (!path || path.length > 512 || /\.d\.[cm]?ts$/i.test(path)) return false
  const parts = path.split('/')
  if (parts.some(part => !/^[\w$-][\w$.-]*$/.test(part) || part.endsWith('.') || part === 'node_modules')) return false
  return !parts.at(-1)!.includes('.') || sourceExtension.test(path)
}

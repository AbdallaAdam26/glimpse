import type { WorkspaceFile } from '../search/search'

export type AccessWorkspace = Pick<WorkspaceFile, 'id' | 'relativePath'>

function valid(value: string) {
  return typeof value === 'string' && !!value.trim() && !/[\p{Cc}\p{Cs}]/u.test(value)
}

export function matchesWorkspace(path: string, { id, relativePath }: AccessWorkspace) {
  if (!valid(id) || !valid(path) || !valid(relativePath) || /[\\:]/.test(relativePath) ||
      relativePath.split('/').some(part => !part || part === '.' || part === '..')) return false
  const file = path.replaceAll('\\', '/')
  return file === relativePath || file.endsWith('/' + relativePath)
}

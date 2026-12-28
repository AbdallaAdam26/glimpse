import { identifier, sourceExtension, sourcePath } from './modulePaths'
import { parseModule } from './parseModule'

const forwarding = /^\s*export\s*\{\s*([\w$]+)\s*\}\s*from\s*(["'])(\.\.?\/[./\w$-]+)\2\s*(?:;\s*)?$/

function destination(path: string, specifier: string) {
  const parts = specifier.split('/')
  if (parts.length > 64) return
  const dir = path.split('/').slice(0, -1)
  if (parts[0] === '.') parts.shift()
  else {
    while (parts[0] === '..') {
      if (!dir.pop()) return
      parts.shift()
    }
  }
  if (dir.length + parts.length > 64) return
  const target = [...dir, ...parts].join('/')
  if (!sourcePath(target) || target === path || target === path.replace(sourceExtension, '')) return
  return specifier
}

export function namedForward(text: string, path: string, imported: string): string | undefined {
  if (typeof text !== 'string' || text.length > 512 * 1024 || typeof path !== 'string' ||
      typeof imported !== 'string' || !identifier.test(imported) || imported === 'default' || imported === 'type') return
  const file = path.replace(/^\.\//, '')
  if (!sourcePath(file) || !sourceExtension.test(file) || file.split('/').length > 64) return
  if (/[^\x00-\x7f]/.test(text)) return
  const match = forwarding.exec(text)
  if (!match || match[1] !== imported || match[3].length > 4096) return
  const specifier = destination(file, match[3])
  if (!specifier) return
  const parsed = parseModule(text.replace(/\s+/g, ' '), file)
  const item = parsed?.tree.topNode.firstChild
  if (item?.name !== 'ExportDeclaration' || item.nextSibling || !item.getChild('ExportGroup')?.getChild('VariableName')) return
  return specifier
}

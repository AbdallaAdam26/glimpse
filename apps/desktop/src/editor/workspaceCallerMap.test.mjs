import assert from 'node:assert/strict'
import test from 'node:test'
import { workspaceCallerMap } from './workspaceCallerMap.ts'

function group(relativePath) {
  const sites = Object.freeze([{ line: 7, column: 3, local: 'load' }, { line: 9, column: 1, local: 'go' }])
  return Object.freeze({ relativePath, sites })
}

test('workspace caller labels use only the necessary path components and preserve original groups', () => {
  const groups = Object.freeze([
    'apps/web/src/index.ts', 'tools/cli/src/index.ts', 'packages/docs/index.ts',
    'packages/srcindex.ts', 'index.ts', 'src/index.ts', 'lib/unique.ts',
  ].map(group))
  const { nodes, omitted } = workspaceCallerMap(groups)
  assert.equal(omitted, 0)
  assert.deepEqual(nodes.map(node => node.label), [
    'web/src/index.ts', 'cli/src/index.ts', 'docs/index.ts', 'srcindex.ts',
    'index.ts', 'src/index.ts', 'unique.ts',
  ])
  nodes.forEach((node, index) => assert.equal(node.group, groups[index]))
})

test('workspace caller labels preserve Unicode, whitespace and case in nested suffixes', () => {
  const groups = ['项目/🌿/测试/読.py', '项目/🪴/测试/読.py', 'src/a b/読.py', 'a/Main.rs', 'b/main.rs'].map(group)
  assert.deepEqual(workspaceCallerMap(groups).nodes.map(node => node.label),
    ['🌿/测试/読.py', '🪴/测试/読.py', 'a b/読.py', 'Main.rs', 'main.rs'])
})

test('the twelve-file limit skips empty groups and considers omitted callers when labeling', () => {
  const empty = { relativePath: 'ignored/item1.ts', sites: [] }
  assert.deepEqual(workspaceCallerMap([]), { nodes: [], omitted: 0 })
  assert.deepEqual(workspaceCallerMap([empty]), { nodes: [], omitted: 0 })
  const files = Array.from({ length: 12 }, (_, i) => group('src/item' + i + '.ts'))
  const groups = [empty, ...files, empty]
  assert.equal(workspaceCallerMap(groups).omitted, 0)
  const { nodes, omitted } = workspaceCallerMap([...groups, group('test/item0.ts'), empty, group('more.ts')])
  assert.equal(nodes.length, 12)
  assert.equal(omitted, 2)
  assert.equal(nodes[0].label, 'src/item0.ts')
  assert.equal(nodes[1].label, 'item1.ts')
  nodes.forEach((node, index) => assert.equal(node.group, files[index]))
})

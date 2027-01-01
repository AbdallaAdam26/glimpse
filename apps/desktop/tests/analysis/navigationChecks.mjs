import assert from 'node:assert/strict'

export async function navigationChecks(t, page, { mount, click, latest, sample }) {
  const outline = () => page.evaluate(() => outlines.at(-1))
  const open = (text, path) => mount(text, path, 1, true)
  const jump = (line, requestId) => page.evaluate(request => window.jump(request), { line, requestId })
  const position = () => page.evaluate(() => ({
    line: view.state.doc.lineAt(view.state.selection.main.head).number,
    focused: view.hasFocus,
    folds: foldCount(),
  }))

  await t.test('TypeScript declarations, methods, duplicate names and source ranges', async () => {
    await open([
      '// function fake() {}', 'export interface Shape {', '  area(): number', '}',
      'type Id = string | number', 'enum Color { Red, Blue }', 'namespace App.UI {',
      '  export class Square implements Shape {', '    #size() { return 1 }',
      '    area() {', '      const text = "function fake() {}"', '      return this.#size()', '    }',
      '    draw = () => {}', '  }', '}', 'declare function draw(id: Id): void;',
    ].join('\r\n'), 'types.ts')
    assert.deepEqual(await outline(), [
      { name: 'Shape', kind: 'interface', line: 2, endLine: 4 },
      { name: 'area', kind: 'method', line: 3, endLine: 3 },
      { name: 'Id', kind: 'type', line: 5, endLine: 5 },
      { name: 'Color', kind: 'enum', line: 6, endLine: 6 },
      { name: 'App.UI', kind: 'namespace', line: 7, endLine: 16 },
      { name: 'Square', kind: 'class', line: 8, endLine: 15 },
      { name: '#size', kind: 'method', line: 9, endLine: 9 },
      { name: 'area', kind: 'method', line: 10, endLine: 13 },
      { name: 'draw', kind: 'method', line: 14, endLine: 14 },
      { name: 'draw', kind: 'function', line: 17, endLine: 17 },
    ])
  })

}

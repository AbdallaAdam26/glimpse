import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright'

export const source = [
  'const prefix = "🌿"',
  'function decode(raw: string) {',
  '  if (!raw) return null',
  '  return JSON.parse(raw)',
  '}',
].join('\r\n')

const { outputFiles } = await build({
  bundle: true, write: false, outdir: 'memory', jsx: 'automatic',
  stdin: { resolveDir: import.meta.dirname, loader: 'tsx', contents: `
    import { createRoot } from 'react-dom/client'
    import { flushSync } from 'react-dom'
    import { EditorState } from '@codemirror/state'
    import { contextUpdates } from '../src/editor/contextUpdates'
    import { readingLanguage } from '../src/editor/languages'
    import { BlockExplanation } from '../src/intelligence'
    import { BlockWalkthrough } from '../src/intelligence/BlockWalkthrough'
    import '../src/context.css'

    const root = createRoot(document.querySelector('#context'))
    window.unmount = () => root.unmount()
    window.jumps = []
    window.requests = []
    const resolve = (target, signal) => new Promise((finish, reject) => {
      requests.push({ target, signal, finish, reject })
    })
    let props
    window.render = patch => {
      props = { ...props, ...patch }
      const Panel = props.walkthrough ? BlockWalkthrough : BlockExplanation
      const key = props.walkthrough && props.block ? JSON.stringify([props.block.line, props.block.name, props.command]) : undefined
      flushSync(() => root.render(<Panel key={key} {...props} jump={line => jumps.push(line)} />))
    }
    window.select = ({ text, path = 'sample.ts', line = 2, revision = 0, enabled, expandTradeoffs, walkthrough, resume }) => {
      const parser = contextUpdates(path, block => render({
        block, path, text, expandTradeoffs, walkthrough, resume, resolve: enabled ? resolve : undefined,
      }))
      for (let i = 0; i < revision; i++) parser.changed()
      const state = EditorState.create({ doc: text, extensions: [readingLanguage(path)] })
      parser.refresh(state.update({ selection: { anchor: state.doc.line(line).from } }).state)
    }
    window.answer = (index, text) => {
      const { target, finish } = requests[index]
      const from = target.from + props.text.replaceAll('\\r\\n', '\\n').slice(target.from).indexOf('JSON.parse')
      const behavior = { text, from, to: from + 10 }
      finish(JSON.stringify({ ...target, behavior, strengths: [], tradeoffs: [] }))
    }
  ` },
})

export async function mount(t, files = outputFiles) {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 540 } })
  page.setDefaultTimeout(3000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    errors.push(route.request().url())
    return route.abort()
  })
  t.after(() => assert.deepEqual(errors, []))
  await page.setContent('<main id="context"></main>')
  for (const file of files) {
    if (file.path.endsWith('.css')) await page.addStyleTag({ content: file.text })
    else await page.addScriptTag({ content: file.text })
  }
  return page
}

export async function mountWithClock(t) {
  const page = await mount(t)
  await page.clock.install({ time: new Date('2025-01-01T12:00:00Z') })
  await page.clock.pauseAt(new Date('2025-01-01T12:00:10Z'))
  return page
}

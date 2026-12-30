import { start } from './fixture.mjs'

export const source = 'function title(name: string) {\n  return format(name)\n}'

export async function editorSource(editor) {
  return (await editor.locator('.cm-line').allTextContents()).join('\n')
}

export async function setup(t, settings, width = 1024) {
  const app = await start(t, source, width, { defaultLevel: 4, fontSize: 14 }, settings)
  const { page, click } = app
  const dialog = page.getByRole('dialog', { name: 'Appearance' })
  async function open() {
    await click('Reading')
    await click('Appearance')
    await dialog.waitFor()
  }
  const field = name => dialog.getByLabel(name, { exact: true })
  const root = page.locator('html')
  const color = key => root.evaluate((node, key) => getComputedStyle(node).getPropertyValue('--' + key), key)
  const writes = () => page.evaluate(() => window.appearances)
  return { ...app, open, dialog, field, color, root, writes }
}

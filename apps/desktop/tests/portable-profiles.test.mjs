import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const current = { defaultLevel: 4, fontSize: 14 }
const saved = { name: 'Desk', settings: { defaultLevel: 2, fontSize: 16 } }
const incoming = { name: 'Desk', settings: {
  defaultLevel: 1, previewLines: 5, evidenceRows: 10, explainStyle: 'interactive', contextSide: 'left', explanationSize: 16, fontSize: 18, fontFamily: 'menlo', lineSpacing: 'relaxed', ligatures: true,
  symbolBreadcrumbs: true, tradeoffHints: false, peekInsights: false, summaryPlacement: 'inline', blockTreatment: 'guides', focusDimming: 'medium', contextLimitKiB: 8, blockSummaries: false,
  smartPairs: true, localCompletions: true,
  readingKeys: { outline: '1', summary: '2', preview: '3', source: '4', nextBlock: 'n', previousBlock: 'p', browseBlocks: 'b' },
  display: { cursorStyle: 'underline', readingWidth: 100, wrap: true, lineNumbers: 'relative', activeLine: false, whitespace: 'all' },
} }

async function profiles(app, list = [saved]) {
  const { page, click } = app
  const log = await store(page, list)
  await page.evaluate(profile => { window.incoming = profile }, incoming)
  await click('Reading')
  await click('Profiles')
  const name = page.getByLabel('Import as')
  const button = name => page.getByRole('button', { name, exact: true })
  const add = button('Add as new')
  const writes = async () => (await log()).filter(([cmd]) => cmd.startsWith('save'))
  return { ...app, name, button, add, log, writes }
}

test('import reviews every setting, requires a distinct name and explicit addition, and preserves dirty text and undo', async t => {
  const { page, name, click, key, add, log, calls, status, editor, errors } =
    await profiles(await launch(t, 'function read() {}', 320, current))
  await click('Back')
  await click('Done')
  await editor.focus()
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await click('Reading')
  await click('Profiles')
  await page.setViewportSize({ width: 320, height: 420 })
  await page.getByLabel('New profile name').fill('Pending')
  await click('Import profile')
  const preview = page.getByRole('dialog', { name: 'Import profile' })
  await preview.waitFor()
  assert.ok(await preview.evaluate(el => !el.scrollTop && el.scrollWidth <= el.clientWidth))
  assert.deepEqual(await preview.locator('dd').allTextContents(), [
    '1 · Outline', 'Outline 1 · Summary 2 · Preview 3 · Source 4 · Next block N · Previous block P · Browse block summaries B',
    '5', 'Menlo · 18 px', 'Relaxed', 'On', '100 columns', 'Underline', 'On', 'relative', 'Off', 'all', 'Default 4', 'On', 'Off', 'Inline', 'Off', '10', 'Interactive', 'Left', '16 px', 'Off', 'Indent guides', 'medium', 'On', 'On', '8 KiB',
  ])
  assert.equal(await name.inputValue(), 'Desk')
  assert.ok(await add.isDisabled())
  await name.fill(' Desk ')
  assert.ok(await add.isDisabled())
  await name.fill('  Travel 📖 ')
  await key('Enter')
  assert.deepEqual((await log()).slice(2), [['import_reader_profile', {}]])
  await key('Tab')
  assert.ok(await add.evaluate(el => document.activeElement === el))
  await key('Enter')
  await page.getByText(/Added “Travel 📖”/).waitFor()
  await page.getByText(/Reading keys · Outline 1 .*Next block N · Previous block P/).waitFor()
  await page.getByText(/Cursor appearance · Underline/).waitFor()
  await page.getByText(/Reading width · 100 columns/).waitFor()
  await page.getByText(/Evidence rows · 10/).waitFor()
  await page.getByText(/Explain style · Interactive/).waitFor()
  await page.getByText(/Context side · Left/).waitFor()
  await page.getByText(/Explanation size · 16 px/).waitFor()
  await page.getByText(/Local completions · On/).waitFor()
  assert.equal(await page.getByLabel('Saved profile').inputValue(), 'Travel 📖')
  assert.equal(await page.getByLabel('New profile name').inputValue(), 'Pending')
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', {
    revision: '0', profiles: [saved, { ...incoming, name: 'Travel 📖' }],
  }])
  await click('Back')
  assert.equal(await page.getByLabel('Default level').inputValue(), '4')
  await click('Done')
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.deepEqual(await calls(), [['open_file', {}]])
  await status('Unsaved')
  assert.match(await editor.innerText(), /^export function/)
  await click('Undo')
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('export sends only the selected saved profile and handles pending, cancel, failure and success', async t => {
  const other = { name: 'Other', settings: { ...saved.settings, ligatures: false, lineSpacing: 'standard' } }
  const { page, key, click, button, log, errors } = await profiles(await start(t, '', 360, current), [saved, other])
  await page.getByLabel('Saved profile').selectOption('Other')
  await page.getByLabel('New profile name').fill('Not saved')
  await page.evaluate(() => { window.delayDialog = true; window.exported = false })
  await click('Export selected')
  await key('Escape')
  await page.getByText('Exporting profile…').waitFor()
  assert.ok(await button('Import profile').isDisabled())
  assert.ok(await button('Apply').isDisabled())
  await page.evaluate(() => { window.delayDialog = false; window.finishDialog() })
  await page.getByText('Export canceled.').waitFor()
  await page.evaluate(() => { window.failDialog = true })
  await click('Export selected')
  await page.getByText(/Couldn’t export/).waitFor()
  await page.evaluate(() => { window.failDialog = false; window.exported = true })
  await click('Export selected')
  await page.getByText('Exported “Other”.').waitFor()
  assert.deepEqual((await log()).slice(1), Array(3).fill(['export_reader_profile', { profile: {
    name: 'Other', settings: saved.settings,
  } }]))
  assert.equal(await page.getByLabel('New profile name').inputValue(), 'Not saved')
  assert.equal(await page.evaluate(() => window.preferences.length), 1)
  assert.deepEqual(errors, [])
})

test('canceled, rejected and invalid imports never write or apply settings', async t => {
  const { page, key, click, name, writes, button, errors } = await profiles(await start(t, '', 360, current), [])
  await page.evaluate(() => { window.incoming = null })
  await click('Import profile')
  await page.getByText('Import canceled.').waitFor()
  assert.equal(await button('Export selected').count(), 0)
  await page.evaluate(() => { window.failDialog = true })
  await click('Import profile')
  await page.getByRole('alert').waitFor()
  await page.evaluate(profile => {
    window.failDialog = false
    window.incoming = { ...profile, settings: { ...profile.settings, source: 'invalid' } }
  }, saved)
  await click('Import profile')
  await page.getByRole('alert').waitFor()
  await page.evaluate(profile => { window.incoming = profile }, saved)
  await click('Import profile')
  await name.waitFor()
  await key('Escape')
  await button('Import profile').waitFor()
  assert.deepEqual(await writes(), [])
  assert.equal(await page.evaluate(() => window.preferences.length), 1)
  assert.deepEqual(errors, [])
})

test('a stale addition retains the review and checks the latest names and capacity before retrying', async t => {
  const { page, click, name, add, button, writes, errors } = await profiles(await start(t, '', 360, current), [])
  await click('Import profile')
  await name.fill('Trip')
  await page.evaluate(profile => {
    window.record = { revision: '3', profiles: [{ ...profile, name: 'Trip' }] }
  }, saved)
  await add.click()
  await click('Reload profiles')
  await name.waitFor()
  assert.equal(await name.inputValue(), 'Trip')
  assert.ok(await add.isDisabled())
  assert.equal((await writes()).length, 1)
  await name.fill('Weekend')
  await page.evaluate(profile => {
    window.record = { revision: '4', profiles: Array.from({ length: 12 }, (_, i) => ({ ...profile, name: String(i) })) }
  }, saved)
  await add.click()
  await click('Reload profiles')
  await page.getByText(/Cancel and delete one/).waitFor()
  assert.ok(await add.isDisabled())
  await click('Cancel')
  assert.ok(await button('Import profile').isDisabled())
  assert.ok(await button('Export selected').isEnabled())
  assert.deepEqual((await writes()).map(([, args]) => args.revision), ['0', '3'])
  assert.deepEqual(errors, [])
})

test('profile transfers keep the result and retry control visible in short windows', async t => {
  const { page, click, button } = await profiles(await start(t, '', 320, current))
  for (const [width, height] of [[320, 320], [720, 540]]) {
    await page.setViewportSize({ width, height })
    for (const [action, failure] of [['Import profile', true], ['Export selected', false]]) {
      await page.evaluate(fail => { window.failDialog = fail; window.exported = false }, failure)
      await click(action)
      const result = page.getByText(failure ? /Couldn’t import/ : 'Export canceled.')
      await result.waitFor()
      await page.waitForFunction(label => document.activeElement.textContent === label, action, { timeout: 2000 })
      const heading = await page.locator('#profiles h2').boundingBox()
      const dialog = await page.locator('#profiles').boundingBox()
      for (const item of [button(action), result]) {
        const box = await item.boundingBox()
        assert.ok(box.y >= heading.y + heading.height)
        assert.ok(box.y + box.height <= dialog.y + dialog.height, action + ' at ' + width)
      }
    }
  }
})

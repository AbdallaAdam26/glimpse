import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const examples = {
  py: 'def format_value(n):\n    return str(n)\n\ndef first(n):\n    return format_value(n)\n\ndef second(n):\n    return format_value(n)',
  rs: 'fn format_value(n: u32) -> u32 {\n    convert(n)\n}\nfn first(n: u32) -> u32 {\n    format_value(n)\n}\nfn second(n: u32) -> u32 {\n    format_value(n)\n}',
}

async function visible(item) {
  return item.evaluate(el => {
    const rect = el.getBoundingClientRect()
    const hit = y => el.contains(document.elementFromPoint(rect.left + rect.width / 2, y))
    return hit(rect.top + 1) && hit(rect.bottom - 1)
  })
}

for (const language of Object.keys(examples)) {
  test(language + ' Relationships reveals callers and Back restores the exact caller after resizing', async t => {
    const { page, key, click, active, errors } = await openReader(t, '/demo/calls.' + language, examples[language])
    await page.setViewportSize({ width: 360, height: 420 })
    await key('F8')
    await click('Diagram')
    const list = page.locator('.relationships-with-callers .callers')
    const heading = list.locator('summary')
    await heading.evaluate(el => el.scrollIntoView({ block: 'end' }))
    await heading.press('Enter')
    const links = list.getByRole('button')
    await links.first().waitFor()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.ok(await visible(links.first()), 'opening the list reveals its first caller')
    await key('Tab')
    await key('Tab')
    const second = links.nth(1)
    assert.ok(await second.evaluate(el => el === document.activeElement))
    await key('Enter')
    await active.filter({ hasText: 'format_value(n)' }).waitFor()
    await page.setViewportSize({ width: 1080, height: 660 })
    await click('Back')
    await active.filter({ hasText: /^(def|fn) format_value/ }).waitFor()
    assert.ok(await second.evaluate(el => el === document.activeElement), 'Back restores caller focus')
    assert.ok(await visible(second))
    await page.setViewportSize({ width: 360, height: 420 })
    await page.waitForFunction(() => document.querySelector('#context')?.hasAttribute('data-short'))
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.ok(await visible(second))
    assert.ok(await visible(heading), 'the heading and both callers fit after stacking')
    await links.first().click()
    await active.filter({ hasText: 'format_value(n)' }).waitFor()
    await click('Back')
    await active.filter({ hasText: /^(def|fn) format_value/ }).waitFor()
    assert.ok(await links.first().evaluate(el => el === document.activeElement))
    assert.ok(await visible(links.first()))
    assert.deepEqual(errors, [])
  })
}

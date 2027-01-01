import { test } from 'node:test'
import { openAnalysis } from './harness.mjs'
import { contextChecks } from './contextChecks.mjs'
import { summaryChecks } from './summaryChecks.mjs'
import { branchChecks } from './branchChecks.mjs'
import { insightChecks } from './insightChecks.mjs'
import { importChecks } from './importChecks.mjs'
import { rangeChecks } from './rangeChecks.mjs'
import { navigationChecks } from './navigationChecks.mjs'
import { loopAwaitChecks } from './loopAwaitChecks.mjs'
import { promiseSettledChecks } from './promiseSettledChecks.mjs'
import { scriptStepChecks } from './stepChecks.mjs'

test('JavaScript and TypeScript', async t => {
  const { page, ...tools } = await openAnalysis(t)
  await contextChecks(t, page, tools.mount, tools.click)
  await summaryChecks(t, page, tools)
  await branchChecks(t, page, tools)
  await insightChecks(t, page, tools.mount, tools.click)
  await importChecks(t, page, tools.mount, tools.click)
  await rangeChecks(t, page, tools)
  await navigationChecks(t, page, tools)
  const more = { ...tools, open: tools.mount }
  await loopAwaitChecks(t, page, more)
  await promiseSettledChecks(t, page, more)
  await scriptStepChecks(t, page, tools)
})

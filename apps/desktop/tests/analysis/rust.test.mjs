import { test } from 'node:test'
import { openAnalysis } from './harness.mjs'
import { rustChecks } from './rustChecks.mjs'
import { rustRangeChecks } from './rustRangeChecks.mjs'
import { rustImportChecks } from './rustImportChecks.mjs'
import { rustCallChecks } from './rustCallChecks.mjs'
import { rustContextChecks } from './rustContextChecks.mjs'
import { rustInsightChecks } from './rustInsightChecks.mjs'
import { rustFlowChecks } from './rustFlowChecks.mjs'

test('Rust', async t => {
  const { page, ...tools } = await openAnalysis(t)
  await rustChecks(t, page, tools)
  await rustRangeChecks(t, page, tools)
  await rustImportChecks(t, page, tools)
  await rustCallChecks(t, page, tools)
  await rustContextChecks(t, page, tools)
  await rustInsightChecks(t, page, tools)
  await rustFlowChecks(t, page, tools)
})

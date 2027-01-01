import { test } from 'node:test'
import { openAnalysis } from './harness.mjs'
import { pythonChecks } from './pythonChecks.mjs'
import { pythonContextChecks } from './pythonContextChecks.mjs'
import { pythonAwaitChecks } from './pythonAwaitChecks.mjs'
import { pythonFlowChecks } from './pythonFlowChecks.mjs'
import { workspaceCallerChecks } from './workspaceCallerChecks.mjs'
import { loopTimingChecks } from './loopTimingChecks.mjs'
import { pythonStepChecks, rustStepChecks } from './stepChecks.mjs'

test('Python and callers in other files', async t => {
  const { page, ...tools } = await openAnalysis(t)
  await pythonChecks(t, page, tools)
  await pythonContextChecks(t, page, tools.mount, tools.click)
  await pythonAwaitChecks(t, page, tools.mount, tools.click)
  await pythonFlowChecks(t, page, tools.mount, tools.click)
  await workspaceCallerChecks(t, page, tools.mount, tools.click)
  await loopTimingChecks(t, page, { ...tools, open: tools.mount })
  await pythonStepChecks(t, page, tools)
  await rustStepChecks(t, page, tools)
})

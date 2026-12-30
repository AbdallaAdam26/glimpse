import './importInsights.test.mjs'
import './namedForward.test.mjs'
import './importAttachment.test.mjs'
import './diagram/DependencyMap.test.mjs'
import './attachmentRange.test.mjs'
import './contextBudget.test.mjs'
import './contextExcerpts.test.mjs'
import './explanationSource.test.mjs'
import './contextOmissions.test.mjs'
import './readingGuide.test.mjs'
import './readingKeys.test.mjs'
import './relatedTests.test.mjs'
import './searchPath.test.mjs'
import './sourceWarnings.test.mjs'
import './workspaceCallerMap.test.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium, webkit } from 'playwright'
import { accessChecks } from './accessChecks.mjs'
import { replacementChecks } from './replacementChecks.mjs'
import { localCompletionChecks } from './localCompletionChecks.mjs'
import { smartPairChecks } from './smartPairChecks.mjs'
import { tabWidthChecks } from './tabWidthChecks.mjs'
import { displayChecks } from './displayChecks.mjs'
import { blockTreatmentChecks } from './blockTreatmentChecks.mjs'
import { relationshipChecks } from './diagram/relationshipChecks.mjs'
import { evidenceLineChecks } from './evidenceLineChecks.mjs'
import { focusChecks } from './focusChecks.mjs'
import { referenceHighlightChecks } from './referenceHighlightChecks.mjs'
import { importPeekChecks } from './importPeekChecks.mjs'
import { definitionPeekChecks } from './definitionPeekChecks.mjs'
import { referenceNavigationChecks } from './referenceNavigationChecks.mjs'
import { searchHitChecks } from './searchHitChecks.mjs'
import { diskChecks } from './diskChecks.mjs'
import { explanationSourceChecks } from './explanationSourceChecks.mjs'
import { isolationChecks } from './isolationChecks.mjs'
import { referenceReadingChecks } from './referenceReadingChecks.mjs'
import { referenceChecks } from './referenceChecks.mjs'
import { referenceTargetChecks } from './referenceTargetChecks.mjs'
import { newFileChecks } from './newFileChecks.mjs'
import { restoreChecks } from './restoreChecks.mjs'
import { rangeChecks } from './rangeChecks.mjs'
import { blockChangeChecks } from './blockChangeChecks.mjs'
import { rustBlockChangeChecks } from './rustBlockChangeChecks.mjs'
import { callPathChecks } from './callPathChecks.mjs'
import { copySelectionChecks } from './copySelectionChecks.mjs'
import { blockDigestChecks } from './blockDigestChecks.mjs'
import { syntaxIssueChecks } from './syntaxIssueChecks.mjs'
import { lineEditChecks } from './lineEditChecks.mjs'
import { blockAvailabilityChecks } from './blockAvailabilityChecks.mjs'
import { readingKeyChecks } from './readingKeyChecks.mjs'
import { browseBlockChecks } from './browseBlockChecks.mjs'
import { actionChecks } from './actionChecks.mjs'
import { anchorChecks } from './anchorChecks.mjs'
import { pythonAnchorChecks } from './pythonAnchorChecks.mjs'
import { rustAnchorChecks } from './rustAnchorChecks.mjs'
import { appearanceChecks } from './appearanceChecks.mjs'
import { tokenStyleChecks } from './tokenStyleChecks.mjs'
import { typographyChecks } from './typographyChecks.mjs'
import { workspaceCallerChecks } from './workspaceCallerChecks.mjs'
import { importChecks } from './importChecks.mjs'
import { incomingCallChecks } from './incomingCallChecks.mjs'
import { insightChecks } from './insightChecks.mjs'
import { outlineSummaryChecks } from './outlineSummaryChecks.mjs'
import { fileSummaryChecks } from './fileSummaryChecks.mjs'
import { inlineSummaryChecks } from './inlineSummaryChecks.mjs'
import { summaryChecks } from './summaryChecks.mjs'
import { branchChecks } from './branchChecks.mjs'
import { contextChecks } from './contextChecks.mjs'
import { previewLineChecks } from './previewLineChecks.mjs'
import { readingChecks } from './readingChecks.mjs'
import { jumpHistoryChecks } from './jumpHistoryChecks.mjs'
import { locationChecks } from './locationChecks.mjs'
import { positionChecks } from './positionChecks.mjs'
import { pythonChecks } from './pythonChecks.mjs'
import { rustChecks } from './rustChecks.mjs'
import { rustRangeChecks } from './rustRangeChecks.mjs'
import { rustImportChecks } from './rustImportChecks.mjs'
import { rustCallChecks } from './rustCallChecks.mjs'
import { rustContextChecks } from './rustContextChecks.mjs'
import { rustFlowChecks } from './rustFlowChecks.mjs'
import { rustInsightChecks } from './rustInsightChecks.mjs'
import { pythonContextChecks } from './pythonContextChecks.mjs'
import { pythonAwaitChecks } from './pythonAwaitChecks.mjs'
import { pythonFlowChecks } from './pythonFlowChecks.mjs'
import { symbolTrailChecks } from './symbolTrailChecks.mjs'
import { navigationChecks } from './navigationChecks.mjs'

const sample = [
  'export function read(id: string) {', '  const a = "🌿"', '  const b = 2',
  '  const hidden = "e\u0301"', '  const d = 4', '  return hidden', '}', '',
].join('\r\n')

test('desktop editor', async t => {
  const { outputFiles } = await build({
    bundle: true, write: false, outdir: 'memory', jsx: 'automatic',
    stdin: { resolveDir: import.meta.dirname, loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client'
      import { flushSync } from 'react-dom'
      import { EditorView } from '@codemirror/view'
      import { foldedRanges, foldEffect, unfoldEffect, syntaxTree } from '@codemirror/language'
      window.parsed = () => syntaxTree(view.state).length === view.state.doc.length
      window.setFold = (from, to, open = false) => view.dispatch({ effects: (open ? unfoldEffect : foldEffect).of({from, to}) })
      window.foldOffsets = () => {
        const offsets = []
        for (const it = foldedRanges(view.state).iter(); it.value; it.next()) offsets.push([it.from, it.to])
        return offsets
      }
      import { replaceNext, replaceAll } from '@codemirror/search'
      import { undo, redo, undoDepth, redoDepth } from '@codemirror/commands'
      import { revisionEndings, serialize } from './endings'
      window.sourceState = () => [serialize(view.state), undoDepth(view.state), redoDepth(view.state)]
      window.isolatedText = () => serialize(island.state)
      window.tryEdits = () => {
        undo(view)
        redo(view)
        replaceNext(view)
        replaceAll(view)
        view.dispatch({ changes: { from: 0, insert: 'a' }, selection: { anchor: 0 } })
        view.dispatch({ changes: { from: 0, to: view.state.doc.length }, filter: false })
        view.dispatch({ effects: revisionEndings('a\\nb') })
      }
      import { completionStatus, currentCompletions } from '@codemirror/autocomplete'
      window.completion = () => completionStatus(view.state)
      window.options = () => currentCompletions(view.state).map(option => option.label)
      import { EditorSelection } from '@codemirror/state'
      import Editor from './Editor'
      import { blockAvailability } from './blockNavigation'
      window.blockAvailability = blockAvailability
      import { expandSyntaxSelection } from './expandSyntaxSelection'
      window.expandSyntaxSelection = expandSyntaxSelection
      import { canRevealCurrentBlock, revealCurrentBlock, selectBlockMatches } from './selectCurrentBlock'
      window.canRevealCurrentBlock = canRevealCurrentBlock
      window.revealCurrentBlock = revealCurrentBlock
      window.selectBlockMatches = selectBlockMatches
      import { digestImports } from './digestImports'
      window.digestImports = digestImports
      import { digestCalls } from './digestCalls'
      window.digestCalls = digestCalls
      import { digestInsights } from './digestInsights'
      window.digestInsights = digestInsights
      import { tradeoffHint } from './tradeoffHint'
      window.tradeoffHint = tradeoffHint
      import { IsolatedBlock } from './IsolatedBlock'
      const dialog = document.body.appendChild(document.createElement('div'))
      const isolated = createRoot(dialog)
      dialog.onkeydown = e => { if (e.key === 'Escape') window.escapes++ }
      window.isolate = (path, text, block = contexts.at(-1), display) => {
        window.escapes = 0
        window.jumps = []
        flushSync(() => isolated.render(path ? <IsolatedBlock display={display} path={path} text={text} block={block}
          onJump={line => jumps.push(line)} /> : null))
        const content = dialog.querySelector('.cm-content')
        window.island = content && EditorView.findFromDOM(content)
        return dialog.querySelector('[role=status]')?.textContent
      }
      import { ReferenceEditor } from './ReferenceEditor'
      import { DiskComparison } from './DiskComparison'
      window.compare = props => {
        flushSync(() => root.render(props ? <DiskComparison {...props} /> : null))
        const content = document.querySelector('.disk-diff .cm-content')
        window.diff = content && EditorView.findFromDOM(content)
      }
      import { BlockDiagram } from './diagram/BlockDiagram'
      window.showDiagram = (block, props = {}) => {
        const host = document.body.appendChild(document.createElement('div'))
        host.id = 'context'
        const diagram = createRoot(host)
        window.renderDiagram = value => flushSync(() => diagram.render(
          <BlockDiagram block={value} jump={() => {}} follow={() => {}} {...props} />))
        window.closeDiagram = () => { diagram.unmount(); host.remove() }
        renderDiagram(block)
      }
      import { supportsReading, supportsContext, supportsAnalysis } from './languages'
      window.supportsContext = supportsContext
      window.supportsAnalysis = supportsAnalysis
      window.supportsReading = supportsReading
      import { blockWalkthrough } from './blockWalkthrough'
      window.blockWalkthrough = blockWalkthrough
      import { explanationEvidence } from './explanationEvidence'
      window.explanationEvidence = explanationEvidence
      import { explanationSource } from './explanationSource'
      window.explanationSource = explanationSource
      import { sliceSource } from './sourceRanges'
      window.sliceSource = sliceSource
      import { resolveAnchor, sameNoteScope } from './noteAnchor'
      window.sameNoteScope = sameNoteScope
      import { pythonReader } from './pythonStructure'
      window.pythonParser = pythonReader.parser
      import { rustReader } from './rustLanguage'
      window.rustParser = rustReader.parser
      window.resolveAnchor = resolveAnchor
      import { namedExport, importedCalls, hasCallerSite } from './workspaceCallers'
      window.namedExport = namedExport
      window.importedCalls = importedCalls
      window.hasCallerSite = hasCallerSite
      import { findExport, findExportTarget } from './exports'
      window.findExport = findExport
      window.findExportTarget = findExportTarget
      import { insightChanges } from './blockDifference'
      import { blockChanges } from './blockChanges'
      window.blockChanges = blockChanges
      window.insightChanges = insightChanges
      import { incomingCalls } from './incomingCalls'
      window.incomingCalls = incomingCalls
      import { callPath } from './callPath'
      window.callPath = callPath
      const root = createRoot(document.body.appendChild(document.createElement('div')))
      window.mount = ([initialText, path='sample.ts', key=1, withOutline=false, initialLevel, withContext=false, withAnchor=false, display, initialHit, readOnly, focusDimming, initialPosition, pinned=false, startEditing, smartPairs, previewLines, localCompletions]) => {
        window.trails = []
        const reportTrail = items => trails.push(items)
        let onSymbolTrailChange
        window.breadcrumbs = (enabled = true) => {
          onSymbolTrailChange = enabled ? reportTrail : undefined
          window.jump()
        }
        let openImport
        window.withOpen = fn => { openImport = fn; window.jump() }
        let peekImport
        window.withPeek = fn => { peekImport = fn; window.jump() }
        let evidenceLine
        window.setEvidence = line => { evidenceLine = line; window.jump() }
        let fileSummaries, fileTradeoffHints
        window.fileHints = value => { fileTradeoffHints = value; window.jump() }
        window.fileRows = token => {
          fileSummaries = token ? (...args) => opened.push([token, ...args]) : undefined
          window.jump()
        }
        let inlineSummary
        window.opened = []
        window.inline = (block = contexts.at(-1), token = 1, hints = true) => {
          inlineSummary = block ? { block, hint: hints ? tradeoffHint(block) : undefined, open: () => opened.push(token) } : undefined
          window.jump()
        }
        let distractionFree
        window.setDistractionFree = value => { distractionFree = value; window.jump() }
        let blockTreatment
        window.setTreatment = (mode, reference) => {
          blockTreatment = mode
          window.jump(undefined, withAnchor, undefined, undefined, undefined, reference)
        }
        window.setPreviewLines = (value, reference) => {
          previewLines = value
          window.jump(undefined, withAnchor, undefined, undefined, undefined, reference)
        }
        window.setCompletions = value => { localCompletions = value; window.jump() }
        window.setPairs = value => { smartPairs = value; window.jump() }
        window.lock = value => { readOnly = value; window.jump() }
        window.setDisplay = (next, reference) => {
          display = next
          window.jump(undefined, withAnchor, undefined, undefined, undefined, reference)
        }
        window.setDimming = value => { focusDimming = value; window.jump() }
        let onJumpHistory
        window.historyLists = []
        window.listJumps = (enabled = true) => {
          onJumpHistory = enabled ? items => historyLists.push(items) : undefined
          window.jump()
        }
        window.locations = []
        window.positions = []
        window.pin = (enabled, next) => { pinned = enabled; initialPosition = next; window.jump() }
        window.contexts = []
        window.anchors = []
        window.searchResults = []
        window.targetResults = []
        window.restoreResults = []
        window.changes = []
        window.digests = []
        let readingKeys
        window.setReadingKeys = keys => { readingKeys = keys; window.jump() }
        let onBrowseBlocks
        window.setBrowseShortcut = fn => { onBrowseBlocks = fn; window.jump() }
        let digestEnabled = false
        window.browseBlocks = enabled => { digestEnabled = enabled; window.jump() }
        window.issueLists = []
        let listIssues = false
        window.listIssues = enabled => { listIssues = enabled; window.jump() }
        window.outlines = []
        window.jump = (jumpTo, enabled=withAnchor, command, restore, searchHit, reference) => flushSync(() => root.render(<>
          <Editor localCompletions={localCompletions} distractionFree={distractionFree} onSymbolTrailChange={onSymbolTrailChange} openImport={openImport} peekImport={peekImport} inlineSummary={inlineSummary} blockTreatment={blockTreatment} previewLines={previewLines} smartPairs={smartPairs} focusDimming={focusDimming} readOnly={readOnly} display={display} key={key} path={path} initialText={initialText} jumpTo={jumpTo} command={command} initialLevel={initialLevel}
            evidenceLine={evidenceLine} searchHit={searchHit} onSearchHitResult={(id, error) => searchResults.push([id, error ?? null])}
            restore={restore} onRestoreResult={(id, error) => restoreResults.push([id, error ?? null, changes.length])}
            startEditing={startEditing} initialPosition={initialPosition} onPositionChange={pinned ? value => positions.push(value) : undefined}
            onJumpHistory={onJumpHistory}
            onLocationChange={value => locations.push(value)}
            onAnchorChange={enabled ? value => anchors.push(value) : undefined}
            onContextChange={withContext ? value => contexts.push(value) : undefined}
            readingKeys={readingKeys} onBrowseBlocks={onBrowseBlocks}
            fileSummaries={fileSummaries} fileTradeoffHints={fileTradeoffHints}
            onBlockDigest={digestEnabled ? digest => digests.push(digest) : undefined}
            onSyntaxIssues={listIssues ? items => issueLists.push(items) : undefined}
            onOutlineChange={withOutline ? items => outlines.push(items) : undefined}
            onChange={text => changes.push(text)} />
          {reference && <ReferenceEditor {...reference} onTargetResult={(id, error) => targetResults.push([id, error ?? null])} />}
        </>))
        jump(undefined, withAnchor, undefined, undefined, initialHit)
        window.view = EditorView.findFromDOM(document.querySelector('.cm-content'))
      }
      window.foldCount = () => foldedRanges(view.state).size
      window.select = pairs => view.dispatch({selection: EditorSelection.create(
        pairs.map(([anchor, head]) => EditorSelection.range(anchor, head)))})
    ` },
  })
  const browser = await (process.env.ENGINE === 'webkit' ? webkit : chromium).launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(3000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  for (const file of outputFiles) {
    if (file.path.endsWith('.css')) await page.addStyleTag({ content: file.text })
    else await page.addScriptTag({ content: file.text })
  }
  const mount = (...args) => page.evaluate(args => window.mount(args), args)
  const latest = () => page.evaluate(() => changes.at(-1))
  const selection = () => page.evaluate(() => view.state.selection.toJSON())
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const folds = page.locator('.glimpse-fold')
  const key = combo => page.keyboard.press(combo)

  await t.test('preview, reverse selection, guarded deletion and undo', async () => {
    await mount(sample)
    assert.equal(await folds.count(), 1)
    assert.equal(await page.locator('.cm-line').first().locator('span').count() > 0, true)
    await page.evaluate(() => { view.focus(); select([[view.state.doc.length, 0]]) })
    const before = await selection()
    await page.keyboard.down('Backspace')
    await page.locator('.glimpse-review').waitFor()
    await page.keyboard.down('Backspace')
    await page.keyboard.up('Backspace')
    assert.equal(await latest(), undefined)
    assert.equal(await folds.count(), 0)
    assert.deepEqual(await selection(), before)
    await key('Backspace')
    assert.equal(await latest(), '')
    await key('ControlOrMeta+z')
    assert.equal(await latest(), sample)
    assert.deepEqual(await selection(), before)
  })

  await t.test('multi-cursor replacement reveals only affected folds', async () => {
    await mount(sample.repeat(3), 'multi.ts')
    await page.evaluate(() => {
      const line = n => view.state.doc.line(n)
      select([[line(2).from, line(6).to], [line(9).from, line(13).to]])
    })
    const replace = () => page.evaluate(() => view.dispatch({
      ...view.state.replaceSelection('X'), userEvent: 'input.paste',
    }))
    const before = await selection()
    await replace()
    assert.equal(await latest(), undefined)
    assert.equal(await folds.count(), 1)
    assert.deepEqual(await selection(), before)
    await replace()
    assert.equal(await latest(), sample.replace(/  const a[^]*?return hidden/, 'X').repeat(2) + sample)
    await click('Undo')
    assert.equal(await latest(), sample.repeat(3))
  })

  await t.test('preview boundaries stay editable and nested folds reveal together', async () => {
    const nested = sample.replace('  const hidden', '  if (id) {\r\n  const hidden').replace('  return', '  }\r\n  return')
    await mount(nested, 'nested.ts')
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.line(3).to, insert: ';' } }))
    assert.equal(await latest(), nested.replace('b = 2', 'b = 2;'))
    assert.equal(await folds.count(), 1)
    await folds.click()
    assert.equal(await folds.count(), 0)
    await page.evaluate(() => select([[view.state.doc.line(4).from, view.state.doc.line(4).from]]))
    await key(process.platform === 'darwin' ? 'Meta+Alt+[' : 'Control+Shift+[')
    assert.equal(await folds.count(), 1)
    await page.evaluate(() => select([[0, 0]]))
    await key(process.platform === 'darwin' ? 'Meta+Alt+[' : 'Control+Shift+[')
    assert.equal(await page.evaluate(() => foldCount()), 2)
    await key('ControlOrMeta+a')
    await key('Backspace')
    assert.equal(await folds.count(), 0)
    assert.equal(await latest(), nested.replace('b = 2', 'b = 2;'))
    await key('Backspace')
    assert.equal(await latest(), '')
    await click('Undo')
    assert.equal(await latest(), nested.replace('b = 2', 'b = 2;'))
  })

  await t.test('find reveals a hidden match and undo cannot silently edit a refolded range', async () => {
    await mount(sample, 'find.ts')
    await page.locator('.cm-content').focus()
    await key('ControlOrMeta+f')
    await page.locator('input[name=search]').pressSequentially('const hidden')
    await key('Enter')
    await key('Escape')
    assert.equal(await folds.count(), 0)
    await page.keyboard.insertText('let hidden')
    await page.waitForFunction(() => changes.length > 0)
    assert.equal(await latest(), sample.replace('const hidden', 'let hidden'))
    await click('Preview')
    assert.equal(await folds.count(), 1)
    await click('Undo')
    assert.equal(await folds.count(), 0)
    assert.equal(await latest(), sample.replace('const hidden', 'let hidden'))
    await click('Undo')
    assert.equal(await latest(), sample)
  })

  await t.test('typing over a fold only replaces source on a second attempt', async () => {
    await mount(sample, 'typing.ts')
    await click('Fold all')
    assert.equal(await folds.count(), 1)
    await key('ControlOrMeta+a')
    await page.keyboard.type('q')
    await page.locator('.glimpse-review').waitFor()
    assert.equal(await latest(), undefined)
    assert.equal(await page.evaluate(() => view.state.selection.main.to), sample.replaceAll('\r\n', '\n').length)
    await page.keyboard.type('x')
    await page.waitForFunction(() => changes.length > 0)
    assert.equal(await latest(), 'x')
    await click('Undo')
    assert.equal(await latest(), sample)
  })

  await t.test('mixed endings, rerenders and reopening the same path', async () => {
    const mixed = '🌿\r\nb\nc\rd\r\n'
    await mount(mixed, 'notes.txt')
    await page.evaluate(() => view.dispatch({ changes: { from: 3, to: 6, insert: 'x\ny' } }))
    assert.equal(await latest(), '🌿\r\nx\r\ny\rd\r\n')
    await mount('ignored', 'notes.txt')
    await click('Undo')
    assert.equal(await latest(), mixed)
    await click('Redo')
    assert.equal(await latest(), '🌿\r\nx\r\ny\rd\r\n')
    await mount('fresh', 'notes.txt', 2)
    assert.equal(await page.getByRole('button', { name: 'Undo', exact: true }).count(), 0)
    await page.evaluate(() => view.focus())
    await key('ControlOrMeta+z')
    assert.equal(await latest(), undefined)
    assert.equal(await page.evaluate(() => view.state.doc.toString()), 'fresh')
  })
  await searchHitChecks(t, page, { mount, click, selection, key, sample })
  await jumpHistoryChecks(t, page, { mount, click, selection })
  await locationChecks(t, page, { mount, key, click, selection, latest })
  await positionChecks(t, page, { mount, click, key, sample, latest })
  await symbolTrailChecks(t, page, { mount, click })
  await navigationChecks(t, page, { mount, click, latest, sample })
  await pythonChecks(t, page, { mount, click, key, latest, selection })
  await rustChecks(t, page, { mount, click, key, latest, selection })
  await rustRangeChecks(t, page, { mount, click })
  await rustImportChecks(t, page, { mount, click })
  await rustCallChecks(t, page, { mount, key, click })
  await rustContextChecks(t, page, { mount, click })
  await rustInsightChecks(t, page, { mount, click })
  await rustFlowChecks(t, page, { mount, click })
  await pythonContextChecks(t, page, mount)
  await pythonAwaitChecks(t, page, mount, click)
  await pythonFlowChecks(t, page, mount, click)
  await previewLineChecks(t, page, { mount, click, key, selection })
  await readingChecks(t, page, { mount, click, latest, sample, selection, key })
  await contextChecks(t, page, mount)
  await outlineSummaryChecks(t, page, { mount, key })
  await fileSummaryChecks(t, page, { mount, click, key })
  await inlineSummaryChecks(t, page, { mount, click, selection })
  await summaryChecks(t, page, { mount, click, selection })
  await branchChecks(t, page, { mount, click })
  await incomingCallChecks(t, page, mount)
  await insightChecks(t, page, mount)
  await importChecks(t, page, mount)
  await workspaceCallerChecks(t, page, mount)
  await rangeChecks(t, page, { mount, click, latest })
  await blockChangeChecks(t, page, mount)
  await rustBlockChangeChecks(t, page, mount)
  await callPathChecks(t, page, mount)
  await copySelectionChecks(t, page, { mount, selection })
  await blockDigestChecks(t, page, { mount, key })
  await syntaxIssueChecks(t, page, { mount, selection })
  await lineEditChecks(t, page, { mount, selection, sample })
  await blockAvailabilityChecks(t, page, { mount, key })
  await readingKeyChecks(t, page, { mount, key, latest })
  await browseBlockChecks(t, page, { mount, key, latest, sample })
  await actionChecks(t, page, { mount, key, latest, sample })
  await anchorChecks(t, page, { mount, click, sample, latest })
  await pythonAnchorChecks(t, page, { mount, click, latest })
  await rustAnchorChecks(t, page, { mount, click, latest })
  await accessChecks(t, page, { mount, sample, selection, key, click })
  await replacementChecks(t, page, { mount, sample, selection, key, click })
  await localCompletionChecks(t, page, { mount, key, latest, selection })
  await smartPairChecks(t, page, { mount, key, sample, click, selection })
  await tabWidthChecks(t, page, { mount, click, sample })
  await displayChecks(t, page, { mount, click, sample, selection, key })
  await blockTreatmentChecks(t, page, { mount, key, selection, click })
  await relationshipChecks(t, page, { mount, key })
  await evidenceLineChecks(t, page, { mount, key })
  await focusChecks(t, page, { mount, click, selection, key, latest })
  await referenceHighlightChecks(t, page, { mount, click, selection, key })
  await importPeekChecks(t, page, { mount, key, selection })
  await definitionPeekChecks(t, page, { mount, selection, key })
  await referenceNavigationChecks(t, page, { mount, selection, key })
  await appearanceChecks(t, page, { mount, click, sample, selection, latest })
  await tokenStyleChecks(t, page, { mount, key, selection, latest })
  await typographyChecks(t, page, { mount, key, selection, latest, sample })
  await restoreChecks(t, page, { mount, sample, selection, key })
  await explanationSourceChecks(t, page, { mount, sample })
  await isolationChecks(t, page, { mount, key })
  await referenceReadingChecks(t, page, { mount, sample, selection, key })
  await referenceChecks(t, page, { mount, sample, selection, key, latest })
  await referenceTargetChecks(t, page, { mount, sample, selection, key, latest })
  await newFileChecks(t, page, { mount, click, key, latest })
  await diskChecks(t, page)
  assert.deepEqual(errors, [])
})

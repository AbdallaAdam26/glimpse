import { keepFocusVisible } from './appearance/keepFocusVisible'
import { FileIcon } from './navigation/FileIcon'
import { ReadingKeyControls } from './ReadingKeyControls'
import { sameKeys } from './readingKeyLabels'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import type { Level } from './editor/reading'
import { LevelOptions, WorkspaceLevelControl } from './WorkspaceLevelControl'
import type { WorkspaceLevel } from './useWorkspaceLevel'
import { DisplayControls } from './DisplayControls'
import { TypographyControls } from './TypographyControls'
import { blockTreatments, contextSides, defaults, evidenceCounts, evidenceLabel, explainStyles, explanationSizes, previewCounts, summaryPlacements, type Settings } from './readerSettings'
import type { useReaderSettings } from './useReaderSettings'
import { Profiles } from './profiles/Profiles'
import { readingControls, useReadingSearch } from './readingSearch'
import { ConnectionSettings } from './ConnectionSettings'
import { SettingsHeading, SettingsIndex } from './SettingsIndex'
import './reading.css'

const saveError = 'Couldn’t save settings. Changes apply only to this session.'

const styleHints = {
  editorial: 'Read a step-by-step explanation with diagrams where helpful.',
  visual: 'Start with a diagram and follow each step back to the code.',
  interactive: 'Try a simulated example when available. Otherwise, read the explanation.',
}

type Props = Omit<ReturnType<typeof useReaderSettings>, 'focus'> & {
  inFile: boolean
  appearance: () => void
  trigger: Ref<HTMLButtonElement>
  workspace?: WorkspaceLevel
  workspaceName?: string
}

export function Reading({ inFile, settings, status, save, fileSummaries, setFileSummaries, localOnly, setLocalOnly, appearance, trigger, workspace, workspaceName }: Props) {
  const { input, query, setQuery, matches, tabs, count, keydown } = useReadingSearch(!!workspace)
  const [keysOpen, setKeysOpen] = useState(false)
  const [anchor, setAnchor] = useState<HTMLElement>()
  const [profiles, setProfiles] = useState(false)
  const profileTrigger = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const position = useRef(0)
  const content = useRef<HTMLDivElement>(null)
  const keysButton = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    if (!keysOpen) return
    const section = document.getElementById('reading-section-7') ?? keysButton.current
    section?.scrollIntoView({ block: 'start' })
  }, [keysOpen])

  function applyWithSummaryDefaults(next: Settings) {
    setFileSummaries(undefined)
    save(next)
  }

  function focusMatch(event: KeyboardEvent<HTMLInputElement>) {
    if (!query.trim() || event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const controls = dialog.current?.querySelectorAll<HTMLElement>(readingControls)
    if (!controls?.length) return
    event.preventDefault()
    controls[event.key === 'ArrowDown' ? 0 : controls.length - 1].focus()
  }

  useLayoutEffect(() => {
    const panel = dialog.current
    if (!anchor || !panel || profiles) return
    if (panel.open) {
      content.current?.scrollTo(0, position.current)
      profileTrigger.current?.focus({ preventScroll: true })
      return keepFocusVisible(content.current)
    }
    panel.returnValue = ''
    panel.showModal()
    content.current?.scrollTo(0, 0)
    content.current?.querySelector('select')?.focus({ preventScroll: true })
    return keepFocusVisible(content.current)
  }, [anchor, profiles])

  useLayoutEffect(() => { content.current?.scrollTo(0, 0) }, [query])

  return <>
    <button ref={trigger} className={inFile ? 'action reading-toggle file-tool' : 'action reading-toggle'}
      aria-label="Reading" data-hint={inFile ? 'Reading settings' : undefined} aria-haspopup="dialog" aria-controls="reading"
      aria-describedby={status === 'failed' ? 'settings-error' : undefined}
      onClick={event => setAnchor(event.currentTarget.closest<HTMLElement>('.filebar[data-quiet]') ?? event.currentTarget)}>
      <FileIcon name={inFile ? "settings" : "reading"} />{!inFile && 'Reading'}
    </button>
    {!anchor && status === 'failed' && <span id="settings-error" hidden>{saveError}</span>}
    {anchor && <dialog id={profiles ? 'profiles' : 'reading'} ref={dialog}
      aria-labelledby={profiles ? 'profiles-title' : 'reading-title'}
      onCancel={event => {
        if (!profiles) return
        event.preventDefault()
        back.current?.click()
      }}
      onKeyDown={profiles ? undefined : keydown} onClose={event => {
        setAnchor(undefined)
        setQuery('')
        setKeysOpen(false)
        if (event.currentTarget.returnValue === 'appearance') appearance()
      }}
      onClick={event => { if (!profiles && event.target === event.currentTarget) dialog.current?.close() }}>
      {profiles ? <Profiles backButton={back} settings={settings} status={status} save={applyWithSummaryDefaults} close={() => setProfiles(false)} /> : <>
      {!query && <SettingsIndex />}
      <header>
        <h2 id="reading-title">Reading settings</h2>
        <div className="profile-heading">
          <div className="preference-search">
            <FileIcon name="search" />
            <input ref={input} type="search" aria-label="Search reading settings" placeholder="Search settings"
              aria-description="Down and Up move to the first and last search results." onKeyDown={focusMatch}
              aria-keyshortcuts="Control+F Meta+F" value={query} onChange={event => setQuery(event.target.value)} />
          </div>
          {matches('Profiles') && <button ref={profileTrigger} className="action" onClick={() => {
            position.current = content.current?.scrollTop ?? 0
            setProfiles(true)
          }}>Profiles</button>}
        </div>
      </header>
      <div className="reading-content" ref={content}>
        {query && <p role="status">{count ? count + (count === 1 ? ' match' : ' matches') + ' · Enter to focus · Esc to clear'
          : 'No matching settings. Press Esc to clear or try “font” or “tabs”.'}</p>}
        {!query && <SettingsHeading index={0} />}
        <div className="reading-pair">
          {matches('Default level') && <label>Default level
            <select value={settings.defaultLevel} aria-describedby="level-hint"
              onChange={event => save({ ...settings, defaultLevel: Number(event.target.value) as Level })}>
              <LevelOptions />
            </select>
          </label>}
          {matches('Preview lines') && <label>Preview lines
            <select value={settings.previewLines}
              onChange={event => save({ ...settings, previewLines: Number(event.target.value) as Settings['previewLines'] })}>
              {previewCounts.map(count => <option key={count} value={count}>
                {count} body {count === 1 ? 'line' : 'lines'}
              </option>)}
            </select>
          </label>}
        </div>
        {matches('Default level') && <p id="level-hint">Default level applies on next open.</p>}
        {workspace && matches('Workspace level') &&
          <WorkspaceLevelControl workspace={workspace} name={workspaceName ?? 'this workspace'} />}
        {!query && <SettingsHeading index={1} />}
        <TypographyControls matches={matches} settings={settings} save={save} />
        {!query && <SettingsHeading index={2} />}
        <DisplayControls matches={matches} tabs={query ? tabs : undefined} display={settings.display} change={display => save({ ...settings, display })} />
        {matches('Symbol breadcrumbs') && <label>Symbol breadcrumbs
          <input type="checkbox" checked={settings.symbolBreadcrumbs}
            onChange={event => save({ ...settings, symbolBreadcrumbs: event.target.checked })} />
        </label>}
        {!query && <SettingsHeading index={3} />}
        {matches('Block summaries') && <label>Block summaries
          <input type="checkbox" checked={settings.blockSummaries}
            onChange={event => applyWithSummaryDefaults({ ...settings, blockSummaries: event.target.checked })} />
        </label>}
        {matches('Summary placement') && <label>Summary placement
          <select className="summary-placement" value={settings.summaryPlacement}
            onChange={event => applyWithSummaryDefaults({ ...settings, summaryPlacement: event.target.value as Settings['summaryPlacement'] })}>
            {Object.entries(summaryPlacements).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
        {matches('File summaries') && <label>File summaries · This session
          <input type="checkbox" checked={fileSummaries}
            onChange={event => setFileSummaries(event.target.checked)} />
        </label>}
        {matches('Trade-off hints') && <label>Trade-off hints
          <input type="checkbox" checked={settings.tradeoffHints}
            onChange={event => save({ ...settings, tradeoffHints: event.target.checked })} />
        </label>}
        {!query && <SettingsHeading index={4} />}
        {matches('Explain style') && <>
          <label>Explain style
            <select value={settings.explainStyle} aria-describedby="explain-style-hint"
              onChange={event => save({ ...settings, explainStyle: event.target.value as Settings['explainStyle'] })}>
              {Object.entries(explainStyles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <p id="explain-style-hint">{styleHints[settings.explainStyle]}</p>
        </>}
        <div className="reading-pair">
          {matches('Evidence rows') && <label>Evidence rows
            <select value={settings.evidenceRows}
              onChange={event => save({ ...settings, evidenceRows: Number(event.target.value) as Settings['evidenceRows'] })}>
              {evidenceCounts.map(count => <option key={count} value={count}>{evidenceLabel(count, ' rows')}</option>)}
            </select>
          </label>}
          {matches('Context side') && <label>Context side
            <select value={settings.contextSide}
              onChange={event => save({ ...settings, contextSide: event.target.value as Settings['contextSide'] })}>
              {Object.entries(contextSides).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>}
        </div>
        {matches('Explanation size') && <label>Explanation size
          <select value={settings.explanationSize}
            onChange={event => save({ ...settings, explanationSize: Number(event.target.value) })}>
            {explanationSizes.map(size => <option key={size} value={size}>{size} px</option>)}
          </select>
        </label>}
        {!query && <SettingsHeading index={5} />}
        {matches('Local explanations only') && <>
          <label>Local explanations only
            <input type="checkbox" checked={localOnly} aria-describedby="local-only-hint"
              onChange={event => setLocalOnly(event.target.checked)} />
          </label>
          <p id="local-only-hint">Hides Review AI access until the app reloads.</p>
        </>}
        {matches('Peek insights') && <label>Peek insights
          <input type="checkbox" checked={settings.peekInsights}
            onChange={event => save({ ...settings, peekInsights: event.target.checked })} />
        </label>}
        {!query && <SettingsHeading index={6} />}
        <div className="reading-pair">
          {matches('Block treatment') && <label>Block treatment
            <select value={settings.blockTreatment}
              onChange={event => save({ ...settings, blockTreatment: event.target.value as Settings['blockTreatment'] })}>
              {Object.entries(blockTreatments).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>}
          {matches('Focus dimming') && <label>Focus dimming
            <select value={settings.focusDimming}
              onChange={event => save({ ...settings, focusDimming: event.target.value as Settings['focusDimming'] })}>
              <option value="off">Off</option>
              <option value="subtle">Subtle</option>
              <option value="medium">Medium</option>
            </select>
          </label>}
        </div>
        {matches('Auto-close pairs') && <label>Auto-close pairs
          <input type="checkbox" checked={settings.smartPairs}
            onChange={event => save({ ...settings, smartPairs: event.target.checked })} />
        </label>}
        {matches('Local completions') && <>
          <label>Local completions
            <input type="checkbox" checked={settings.localCompletions} aria-describedby="completions-hint"
              onChange={event => save({ ...settings, localCompletions: event.target.checked })} />
          </label>
          <p id="completions-hint">Ctrl+Space lists symbols in this file.</p>
        </>}
        {!query && <SettingsHeading index={7} />}
        <div hidden={!matches('Reading keys')}>
          <button ref={keysButton} className="action key-toggle" aria-expanded={keysOpen} onClick={() => setKeysOpen(!keysOpen)}>
            Reading keys<span aria-hidden="true">F6 · {sameKeys(settings.readingKeys) ? 'Default' : 'Custom'} {keysOpen ? '−' : '+'}</span>
          </button>
          {keysOpen && <ReadingKeyControls key={JSON.stringify(settings.readingKeys)} keys={settings.readingKeys}
            apply={readingKeys => {
              save({ ...settings, readingKeys })
              keysButton.current?.focus()
            }} />}
        </div>
        {!query && <SettingsHeading index={8} />}
        {matches('OpenCode Go') && <ConnectionSettings />}
      </div>
      <footer>
        {status === 'fallback' && <p role="status">Couldn’t load preferences. Using defaults.</p>}
        {status === 'failed' && <p id="settings-error" role="alert">{saveError}
          <button className="action" onClick={() => save(settings)}>Retry save</button>
        </p>}
        {status === 'saving' && <span role="status">Saving…</span>}
        {matches('Appearance') && <button className="action appearance-toggle" aria-haspopup="dialog"
          onClick={() => dialog.current?.close('appearance')}>Appearance<span aria-hidden="true">›</span></button>}
        {!query && <button className="action" onClick={() => { setKeysOpen(false); applyWithSummaryDefaults(defaults) }}>Reset</button>}
        <button className="action" onClick={() => dialog.current?.close()}>Done</button>
      </footer>
      </>}
    </dialog>}
  </>
}

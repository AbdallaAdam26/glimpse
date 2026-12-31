import { keySummary } from '../readingKeyLabels'
import { blockTreatments, contextSides, cursorLabel, evidenceLabel, explainStyles, summaryPlacements, widthLabel } from '../readerSettings'
import { tabSummary } from '../tabWidths'
import { fonts, spacing } from '../typography'
import { capacity, profileName, type Profile } from './profileStore'

type Props = {
  profile: Profile
  profiles: Profile[]
  input: string
  rename: (name: string) => void
  add: (profile: Profile) => void
  busy: boolean
}

const levels = ['Outline', 'Summary', 'Preview', 'Source']
const enabled = (on: boolean) => on ? 'On' : 'Off'

export function ImportReview({ profile, profiles, input, rename, add, busy }: Props) {
  const name = profileName(input)
  const issue = profiles.length >= capacity ? '12 profiles saved. Cancel and delete one to make room.'
    : !name ? 'Use 1–40 characters without controls.'
    : profiles.some(p => p.name === name) ? 'Name already used. Choose a new name.' : ''
  const { settings } = profile
  const { display } = settings
  return <>
    <p>Review “{profile.name}” before adding it. Your current Reading settings will stay unchanged.</p>
    <dl className="profile-preview" tabIndex={0} aria-label="Imported settings">
      <dt>Default level</dt><dd>{settings.defaultLevel} · {levels[settings.defaultLevel - 1]}</dd>
      <dt>Reading keys</dt><dd>{keySummary(settings.readingKeys)}</dd>
      <dt>Preview lines</dt><dd>{settings.previewLines}</dd>
      <dt>Code font</dt><dd>{fonts[settings.fontFamily].label} · {settings.fontSize} px</dd>
      <dt>Line spacing</dt><dd>{spacing[settings.lineSpacing].label}</dd>
      <dt>Ligatures</dt><dd>{enabled(settings.ligatures)}</dd>
      <dt>Reading width</dt><dd>{widthLabel(display.readingWidth)}</dd>
      <dt>Cursor appearance</dt><dd>{cursorLabel(display.cursorStyle)}</dd>
      <dt>Wrap lines</dt><dd>{enabled(display.wrap)}</dd>
      <dt>Line numbers</dt><dd>{display.lineNumbers}</dd>
      <dt>Active line</dt><dd>{enabled(display.activeLine)}</dd>
      <dt>Whitespace</dt><dd>{display.whitespace}</dd>
      <dt>Tab widths</dt><dd>{tabSummary(display.tabWidths)}</dd>
      <dt>Symbol breadcrumbs</dt><dd>{enabled(settings.symbolBreadcrumbs)}</dd>
      <dt>Block summaries</dt><dd>{enabled(settings.blockSummaries)}</dd>
      <dt>Summary placement</dt><dd>{summaryPlacements[settings.summaryPlacement]}</dd>
      <dt>Trade-off hints</dt><dd>{enabled(settings.tradeoffHints)}</dd>
      <dt>Evidence rows</dt><dd>{evidenceLabel(settings.evidenceRows)}</dd>
      <dt>Explain style</dt><dd>{explainStyles[settings.explainStyle]}</dd>
      <dt>Context side</dt><dd>{contextSides[settings.contextSide]}</dd>
      <dt>Explanation size</dt><dd>{settings.explanationSize} px</dd>
      <dt>Peek insights</dt><dd>{enabled(settings.peekInsights)}</dd>
      <dt>Block treatment</dt><dd>{blockTreatments[settings.blockTreatment]}</dd>
      <dt>Focus dimming</dt><dd>{settings.focusDimming}</dd>
      <dt>Auto-close pairs</dt><dd>{enabled(settings.smartPairs)}</dd>
      <dt>Local completions</dt><dd>{enabled(settings.localCompletions)}</dd>
      <dt>Context limit</dt><dd>{settings.contextLimitKiB ? settings.contextLimitKiB + ' KiB' : 'Off'}</dd>
    </dl>
    <label>Import as
      <input autoComplete="off" value={input} disabled={busy} aria-invalid={!!issue}
        aria-describedby="import-hint" onChange={event => rename(event.target.value)} />
    </label>
    <p id="import-hint" aria-live="polite">{issue || 'Names are stored as plain text.'}</p>
    <div className="choices">
      <button className="action add-profile" disabled={busy || !!issue}
        onClick={() => { if (name && !issue) add({ name, settings }) }}>Add as new</button>
    </div>
  </>
}

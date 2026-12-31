import { defaultReadingKeys, isReadingKeys, type ReadingKeys } from './editor/readingKeys'
import { sameKeys } from './readingKeyLabels'
import type { FocusDimming } from './editor/focusDimming'
import { validTabWidths } from './tabWidths'
import type { ReaderDisplay } from './editor/readerDisplay'
import { readTypography, standardType, storedTypography, type Typography } from './typography'
import type { Level } from './editor/reading'

export const blockTreatments = {
  minimal: 'Minimal',
  document: 'Document',
  bordered: 'Bordered',
  guides: 'Indent guides',
}

export const explainStyles = { editorial: 'Editorial', visual: 'Visual', interactive: 'Interactive' }
export const contextSides = { right: 'Right', left: 'Left' }
export const summaryPlacements = { bottom: 'Bottom line', inline: 'Inline', file: 'Entire file' }
export const cursorStyles = { wide: 'Wide', underline: 'Underline' }
export const cursorLabel = (style?: ReaderDisplay['cursorStyle']) => style ? cursorStyles[style] : 'Standard'
export const readingWidths = [80, 100, 120] as const
export const widthLabel = (width?: ReaderDisplay['readingWidth']) => width ? width + ' columns' : 'Full width'
export const previewCounts = [1, 2, 3, 4, 5] as const
export const evidenceCounts = [0, 3, 5, 10] as const
export const evidenceLabel = (count: Settings['evidenceRows'], suffix = '') => count === 0 ? 'On demand' : count + suffix
export const contextLimits = [0, 8, 32, 128] as const

export type Settings = Typography & {
  readingKeys: ReadingKeys
  defaultLevel: Level
  previewLines: typeof previewCounts[number]
  evidenceRows: typeof evidenceCounts[number]
  explanationSize: number
  fontSize: number
  display: ReaderDisplay
  blockTreatment: keyof typeof blockTreatments
  blockSummaries: boolean
  explainStyle: keyof typeof explainStyles
  contextSide: keyof typeof contextSides
  summaryPlacement: keyof typeof summaryPlacements
  tradeoffHints: boolean
  peekInsights: boolean
  symbolBreadcrumbs: boolean
  smartPairs: boolean
  localCompletions: boolean
  focusDimming: FocusDimming
  contextLimitKiB: typeof contextLimits[number]
}

export const defaults: Settings = {
  readingKeys: defaultReadingKeys,
  defaultLevel: 3,
  previewLines: 3,
  evidenceRows: 5,
  explanationSize: 13,
  fontSize: 14,
  ...standardType,
  blockTreatment: 'minimal',
  blockSummaries: true,
  explainStyle: 'editorial',
  contextSide: 'right',
  summaryPlacement: 'bottom',
  tradeoffHints: true,
  peekInsights: true,
  symbolBreadcrumbs: false,
  smartPairs: false,
  localCompletions: false,
  focusDimming: 'off',
  contextLimitKiB: 0,
  display: { wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off' },
}

export const explanationSizes = Array.from({ length: 9 }, (_, index) => index + 12)
export const sizes = Array.from({ length: 13 }, (_, index) => index + 12)

function validTreatment(value: unknown): value is Settings['blockTreatment'] {
  return typeof value === 'string' && Object.hasOwn(blockTreatments, value)
}

function validDisplay(value: unknown): value is ReaderDisplay {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key =>
    Object.hasOwn(defaults.display, key) || key === 'tabWidths' || key === 'readingWidth' || key === 'cursorStyle')
    && (!('cursorStyle' in value) || (typeof value.cursorStyle === 'string' && Object.hasOwn(cursorStyles, value.cursorStyle)))
    && (!('readingWidth' in value) || readingWidths.some(width => width === value.readingWidth))
    && (!('tabWidths' in value) || validTabWidths(value.tabWidths))
    && 'wrap' in value && typeof value.wrap === 'boolean'
    && 'activeLine' in value && typeof value.activeLine === 'boolean'
    && 'lineNumbers' in value && (value.lineNumbers === 'absolute' || value.lineNumbers === 'relative' || value.lineNumbers === 'off')
    && 'whitespace' in value && (value.whitespace === 'off' || value.whitespace === 'trailing' || value.whitespace === 'all')
}

export function readSettings(value: unknown): Settings | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  if (!('defaultLevel' in value) || !('fontSize' in value)) return
  const { defaultLevel, fontSize } = value
  if (defaultLevel !== 1 && defaultLevel !== 2 && defaultLevel !== 3 && defaultLevel !== 4) return
  if (typeof fontSize !== 'number' || !sizes.includes(fontSize)) return
  if (Object.keys(value).some(key => !Object.hasOwn(defaults, key))) return
  const explanationSize = 'explanationSize' in value ? value.explanationSize : defaults.explanationSize
  if (typeof explanationSize !== 'number' || !explanationSizes.includes(explanationSize)) return
  const readingKeys = 'readingKeys' in value ? value.readingKeys : defaultReadingKeys
  if (!isReadingKeys(readingKeys)) return
  const count = 'previewLines' in value ? value.previewLines : defaults.previewLines
  const previewLines = previewCounts.find(size => size === count)
  if (previewLines === undefined) return
  const rows = 'evidenceRows' in value ? value.evidenceRows : defaults.evidenceRows
  const evidenceRows = evidenceCounts.find(size => size === rows)
  if (evidenceRows === undefined) return
  const typography = readTypography(value)
  if (!typography) return
  const blockTreatment = 'blockTreatment' in value ? value.blockTreatment : defaults.blockTreatment
  if (!validTreatment(blockTreatment)) return
  const blockSummaries = 'blockSummaries' in value ? value.blockSummaries : defaults.blockSummaries
  if (typeof blockSummaries !== 'boolean') return
  const explainStyle = 'explainStyle' in value ? value.explainStyle : defaults.explainStyle
  if (explainStyle !== 'editorial' && explainStyle !== 'visual' && explainStyle !== 'interactive') return
  if ('contextSide' in value && value.contextSide !== 'left') return
  const contextSide = 'contextSide' in value ? 'left' : defaults.contextSide
  let summaryPlacement = defaults.summaryPlacement
  if ('summaryPlacement' in value) {
    if (value.summaryPlacement !== 'inline' && value.summaryPlacement !== 'file') return
    summaryPlacement = value.summaryPlacement
  }
  if ('tradeoffHints' in value && value.tradeoffHints !== false) return
  if ('peekInsights' in value && value.peekInsights !== false) return
  const tradeoffHints = !('tradeoffHints' in value)
  const peekInsights = !('peekInsights' in value)
  if ('symbolBreadcrumbs' in value && value.symbolBreadcrumbs !== true) return
  const symbolBreadcrumbs = 'symbolBreadcrumbs' in value
  if ('localCompletions' in value && value.localCompletions !== true) return
  const localCompletions = 'localCompletions' in value
  const smartPairs = 'smartPairs' in value ? value.smartPairs : defaults.smartPairs
  if (typeof smartPairs !== 'boolean') return
  const focusDimming = 'focusDimming' in value ? value.focusDimming : defaults.focusDimming
  if (focusDimming !== 'off' && focusDimming !== 'subtle' && focusDimming !== 'medium') return
  const limit = 'contextLimitKiB' in value ? value.contextLimitKiB : defaults.contextLimitKiB
  const contextLimitKiB = contextLimits.find(size => size === limit)
  if (contextLimitKiB === undefined) return
  const display = 'display' in value ? value.display : defaults.display
  if (!validDisplay(display)) return
  return {
    readingKeys, defaultLevel, previewLines, evidenceRows, explanationSize, fontSize, ...typography, display,
    blockTreatment, blockSummaries, explainStyle, contextSide, summaryPlacement, tradeoffHints, peekInsights,
    symbolBreadcrumbs, smartPairs, localCompletions, focusDimming, contextLimitKiB,
  }
}

export function storedSettings(settings: Settings) {
  const {
    readingKeys, defaultLevel, previewLines, evidenceRows, explanationSize, fontSize, display,
    blockTreatment, blockSummaries, explainStyle, contextSide, summaryPlacement, tradeoffHints, peekInsights,
    symbolBreadcrumbs, smartPairs, localCompletions, focusDimming, contextLimitKiB,
  } = settings
  const base = {
    defaultLevel,
    fontSize,
    ...(explanationSize !== defaults.explanationSize && { explanationSize }),
    ...storedTypography(settings),
    ...(!sameKeys(readingKeys) && { readingKeys }),
    ...(previewLines !== defaults.previewLines && { previewLines }),
    ...(evidenceRows !== defaults.evidenceRows && { evidenceRows }),
    ...(contextLimitKiB !== 0 && { contextLimitKiB }),
    ...(blockTreatment !== defaults.blockTreatment && { blockTreatment }),
    ...(!blockSummaries && { blockSummaries }),
    ...(explainStyle !== defaults.explainStyle && { explainStyle }),
    ...(contextSide === 'left' && { contextSide }),
    ...(summaryPlacement !== defaults.summaryPlacement && { summaryPlacement }),
    ...(!tradeoffHints && { tradeoffHints }),
    ...(!peekInsights && { peekInsights }),
    ...(symbolBreadcrumbs && { symbolBreadcrumbs }),
    ...(smartPairs && { smartPairs }),
    ...(localCompletions && { localCompletions }),
    ...(focusDimming !== 'off' && { focusDimming }),
  }
  const { tabWidths, ...options } = display
  if (tabWidths && Object.keys(tabWidths).length) return { ...base, display }
  const standard = defaults.display
  if (display.readingWidth === undefined && display.cursorStyle === undefined &&
      display.wrap === standard.wrap && display.lineNumbers === standard.lineNumbers &&
      display.activeLine === standard.activeLine && display.whitespace === standard.whitespace) {
    return base
  }
  return { ...base, display: options }
}

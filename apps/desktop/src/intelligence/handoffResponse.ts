import { readExplanation, type ExplanationTarget } from './explanation'
import type { ReviewedSelection } from './useExplanation'

export const responseLimit = 8192
export const sizeError = 'Paste up to 8,192 UTF-16 units, including fences. Your previous text is unchanged.'

const jsonFence = /^[ \t\r\n]*```json[ \t]*\r?\n([\s\S]*)\n[ \t]*```[ \t\r\n]*$/i

export function handoffResponse(raw: string, target: ExplanationTarget, { source, line }: ReviewedSelection) {
  if (raw.length > responseLimit) return sizeError
  const json = jsonFence.exec(raw)?.[1] ?? raw
  const result = readExplanation(json, target, source, line)
  if (result === 'stale') return 'Response belongs to a different prompt. Paste the answer to the current prompt.'
  if (result) return result
  try {
    JSON.parse(json)
  } catch {
    return 'Check the JSON. Paste one object without commentary. A single JSON fence is allowed.'
  }
  return 'Check the JSON fields and citations. Use distinct claims with offsets inside the selection.'
}

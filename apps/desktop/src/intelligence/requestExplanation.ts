import { readExplanation, type Explanation, type ExplanationTarget } from './explanation'
import type { explanationSource } from '../editor/explanationSource'

export type ResolveExplanation = (target: ExplanationTarget, signal: AbortSignal) => Promise<string>
export type Outcome = 'pending' | 'unavailable' | 'invalid' | Explanation

const timeoutMs = 15_000

export async function requestExplanation(
  { source, line, revision, from, to }: NonNullable<ReturnType<typeof explanationSource>>,
  resolve: ResolveExplanation,
  controller: AbortController,
  publish: (outcome?: Outcome) => void,
) {
  const { signal } = controller
  const target = Object.freeze({
    requestId: crypto.getRandomValues(new Uint32Array(4)).join('-'),
    revision, from, to,
  })
  const deadline = window.setTimeout(() => {
    controller.abort()
    publish('unavailable')
  }, timeoutMs)
  const clear = () => clearTimeout(deadline)
  signal.addEventListener('abort', clear, { once: true })
  try {
    const request = resolve(target, signal)
    if (!signal.aborted) publish('pending')
    const response = await request
    if (signal.aborted) return
    const reply = readExplanation(response, target, source, line)
    publish(reply === 'stale' ? undefined : reply ?? 'invalid')
  } catch {
    if (!signal.aborted) publish('unavailable')
  } finally {
    clear()
    signal.removeEventListener('abort', clear)
  }
}

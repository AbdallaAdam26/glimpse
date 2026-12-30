import { invoke } from '@tauri-apps/api/core'
import { checkWorkspace, type ReviewWorkspace } from './checkWorkspace'
import { begin, type GoSession } from './goSession'
import { readExplanation } from './explanation'
import type { ReviewedSelection } from './useExplanation'

export async function explainGo(workspace: ReviewWorkspace, { sessionId, route }: GoSession, selection: ReviewedSelection,
  signal: AbortSignal, dispatched: () => void) {
  const { source, from, to, revision, line } = selection
  if (selection.warnings().length) throw 'invalid_selection'
  signal.throwIfAborted()
  const requestId = crypto.getRandomValues(new Uint32Array(4)).join('-')
  const target = { requestId, revision, from, to }
  const cancel = () => { void invoke('go_cancel', { requestId }).catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const attemptId = await begin({ kind: 'explain', sessionId, requestId })
    if (signal.aborted) {
      cancel()
      signal.throwIfAborted()
    }
    const verified = await checkWorkspace(workspace)
    signal.throwIfAborted()
    if (!verified) {
      cancel()
      throw 'invalid_selection'
    }
    dispatched()
    const result = await invoke<unknown>('go_explain', {
      ...workspace, ...(route === 'cli' ? { route } : {}), attemptId, sessionId, approved: true, privacyApproved: true,
      selection: { ...target, firstLine: line, source, complete: true },
    })
    signal.throwIfAborted()
    const reply = readExplanation(result, target, source, line)
    if (reply === 'stale') throw 'stale'
    if (!reply) throw 'invalid_response'
    return reply
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

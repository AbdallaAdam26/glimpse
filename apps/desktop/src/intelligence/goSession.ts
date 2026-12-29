import { invoke } from '@tauri-apps/api/core'

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i

export function validKey(value: string) {
  return /^[A-Za-z0-9._~+/=-]{1,4096}$/.test(value)
}

type Reservation = { kind: 'connect' } | { kind: 'explain'; sessionId: string; requestId: string }

export async function begin(args: Reservation) {
  const id = await invoke<unknown>('go_begin', args)
  if (typeof id !== 'string' || !uuid.test(id)) throw new Error()
  return id
}

function parseSession(value: unknown) {
  if (value && typeof value === 'object' && Object.keys(value).length === 2 &&
      'connected' in value && 'sessionId' in value) {
    if (value.connected === false && value.sessionId === null) return null
    if (value.connected === true && typeof value.sessionId === 'string' && uuid.test(value.sessionId)) return value.sessionId
  }
  throw new Error()
}

export async function session() {
  return parseSession(await invoke('go_status'))
}

export function connectionAttempt() {
  let attemptId: string | undefined
  let cancelled = false

  async function cancel() {
    cancelled = true
    if (attemptId) await invoke('go_disconnect', { attemptId })
  }

  async function connect(key: string) {
    attemptId = await begin({ kind: 'connect' })
    try {
      if (cancelled) throw 'cancelled'
      const value = await invoke('go_connect', { attemptId, key, billingAcknowledged: true })
      if (cancelled) throw 'cancelled'
      const id = parseSession(value)
      if (!id) throw new Error()
      return id
    } catch (reason) {
      await cancel()
      throw reason
    }
  }

  return { connect, cancel }
}

export function disconnect() {
  return invoke<void>('go_disconnect')
}

const errors = {
  invalid_key: 'Check your Console key and its model permissions.',
  disconnected: 'Session ended. Connect again to continue.',
  busy: 'OpenCode Go is busy. Wait for the current request to finish.',
  cancelled: 'Request cancelled.',
  approval_required: 'Review this selection and approve it again.',
  unavailable: 'OpenCode Go is unavailable. Check your connection and try again.',
  limit: 'OpenCode usage limit reached. Check your plan before trying again.',
  stale: 'The selection or session changed. Reopen the review.',
  invalid_selection: 'Check the saved file and workspace, then reopen the review.',
  invalid_response: 'The explanation failed validation. Review the source before retrying.',
}

export function goError(reason: unknown) {
  return typeof reason === 'string' && Object.hasOwn(errors, reason)
    ? errors[reason as keyof typeof errors] : errors.unavailable
}

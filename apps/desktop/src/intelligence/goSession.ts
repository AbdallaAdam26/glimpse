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

export type ConnectionInput = { route: 'direct'; key: string } | { route: 'cli' }
export type GoSession = { sessionId: string; route: ConnectionInput['route'] }

function parseSession(value: unknown): GoSession | null {
  if (!value || typeof value !== 'object' || !('connected' in value) || !('sessionId' in value)) throw new Error()
  const fields = Object.keys(value).length
  if (fields === 2 && value.connected === false && value.sessionId === null) return null
  const sessionId = value.sessionId
  if (value.connected !== true || typeof sessionId !== 'string' || !uuid.test(sessionId)) throw new Error()
  if (fields === 2) return { sessionId, route: 'direct' }
  if (fields === 3 && 'route' in value && value.route === 'cli') return { sessionId, route: 'cli' }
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

  async function connect(input: ConnectionInput) {
    attemptId = await begin({ kind: 'connect' })
    try {
      if (cancelled) throw 'cancelled'
      const args = { attemptId, billingAcknowledged: true }
      const value = input.route === 'cli'
        ? await invoke('go_connect_cli', { ...args, archiveAcknowledged: true })
        : await invoke('go_connect', { ...args, key: input.key })
      if (cancelled) throw 'cancelled'
      const result = parseSession(value)
      if (result?.route !== input.route) throw new Error()
      return result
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

export function sessionEnded(reason: unknown) {
  return reason === 'invalid_key' || reason === 'disconnected' || reason === 'cli_auth' || reason === 'cli_unavailable'
}

const errors = {
  cli_unavailable: 'OpenCode CLI is unavailable. Check the local installation, then reconnect.',
  cli_auth: 'OpenCode denied access. Check your CLI sign-in and Go permissions, then reconnect.',
  invalid_key: 'Check your Console key and its model permissions.',
  disconnected: 'Session ended. Connect again to continue.',
  busy: 'OpenCode Go is busy. Wait for the current request to finish.',
  cancelled: 'Request cancelled.',
  approval_required: 'Review this selection and approve it again.',
  unavailable: 'OpenCode Go is unavailable. Check your connection and try again.',
  limit: 'OpenCode usage limit reached. Check your plan before trying again.',
  stale: 'The selection or session changed. Check the session and review the selection again.',
  invalid_selection: 'Check the saved file and workspace, then reopen the review.',
  invalid_response: 'The reply failed validation. A retry sends a new request and may cost more.',
}

export function goError(reason: unknown) {
  return typeof reason === 'string' && Object.hasOwn(errors, reason)
    ? errors[reason as keyof typeof errors] : errors.unavailable
}

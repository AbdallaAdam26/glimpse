export function draftError(action: string, kind: string, reason: unknown) {
  const detail = String(reason).trim()
  const message = 'Couldn’t ' + action + ' ' + kind + '.'
  return detail ? message + ' ' + detail + (/[.!?]$/.test(detail) ? '' : '.') : message
}

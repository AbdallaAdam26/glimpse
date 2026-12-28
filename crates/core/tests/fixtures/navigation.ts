export function requireAuth(ready: boolean) {
  return validateSession(ready)
}

function validateSession(ready: boolean) {
  return ready ? "Ready 🦀" : "等待"
}

import { useRef, useState } from 'react'
import './history/dialogs.css'

export function useDiscardDialog(name: string, dirty: boolean, busy: boolean, noteDraft: boolean) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [action, setAction] = useState('')
  const answer = useRef<(discard: boolean) => void>(() => {})
  async function confirmDiscard(action: string) {
    const prompt = dialog.current!
    if (busy || prompt.open) return false
    if (!dirty) return true
    setAction(action)
    prompt.showModal()
    return new Promise<boolean>(resolve => { answer.current = resolve })
  }

  function respond(discard: boolean) {
    dialog.current?.close()
    answer.current(discard)
  }

  const prompt = (
    <dialog className="discard-confirm" onCancel={() => respond(false)} ref={dialog} aria-labelledby="question">
      <h2 id="question">Discard unsaved changes to {name}?</h2>
      {noteDraft && <p>Your unsaved note draft will be discarded.</p>}
      <div className="choices">
        <button className="action" type="button" onClick={() => respond(false)} autoFocus>Cancel</button>
        <button className="action danger" type="button" onClick={() => respond(true)}>{action}</button>
      </div>
    </dialog>
  )
  return { prompt, confirmDiscard }
}

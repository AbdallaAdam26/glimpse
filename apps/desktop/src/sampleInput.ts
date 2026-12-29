import type { KeyboardEvent } from 'react'
import type { useReaderNavigation } from './navigation/useReaderNavigation'
import { isFileShortcut } from './shortcuts'

export function sampleInput(actions: ReturnType<typeof useReaderNavigation>['actions']) {
  function captureKeys(event: KeyboardEvent) {
    if (!event.nativeEvent.isComposing && (event.metaKey || event.ctrlKey) &&
        isFileShortcut(event.key, event.shiftKey)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.defaultPrevented || event.nativeEvent.isComposing) return
    if (event.target instanceof Element && event.target.closest('input, textarea, select, dialog')) return
    const { canBack, canForward, editor } = actions
    const back = event.key === 'ArrowLeft' && canBack
    if (!back && !(event.key === 'ArrowRight' && canForward)) return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) editor(back ? 'back' : 'forward')
  }

  return { onKeyDownCapture: captureKeys }
}

import { useCallback, useState, type RefObject } from 'react'
import { EditorView } from '@codemirror/view'
import type { BlockContext } from '../editor/blockContext'
import { expandSyntaxSelection } from '../editor/expandSyntaxSelection'
import { isolatedSource } from '../editor/contextSnapshot'
import { selectBlockMatches, selectCurrentBlock } from '../editor/selectCurrentBlock'

export function useBlockCommandCheck(workspace: RefObject<HTMLElement | null>, path: string, supported: boolean) {
  const [eligible, setEligible] = useState<{ block: boolean; matches: boolean; syntax: boolean }>()
  const checkBlockCommands = useCallback((open: boolean) => {
    if (!open || !supported) return setEligible(undefined)
    const source = workspace.current?.querySelector<HTMLElement>('#primary-source .cm-content')
    const view = source && EditorView.findFromDOM(source)
    const state = view?.state
    const block = !!state && !!selectCurrentBlock(state, path)
    const matches = block && !state.selection.main.empty && !!selectBlockMatches(state, path)
    const syntax = !!state && !!expandSyntaxSelection(state, path)
    setEligible({ block, matches, syntax })
  }, [workspace, path, supported])

  function canSelect(text: string, block: BlockContext | null) {
    const canSelectBlock = !!(eligible?.block && block && isolatedSource(path, text, block))
    return {
      canSelectBlock,
      canSelectBlockMatches: canSelectBlock && !!eligible?.matches,
      canExpandSyntax: !!eligible?.syntax,
    }
  }

  return { checkingBlock: eligible !== undefined, checkBlockCommands, canSelect }
}

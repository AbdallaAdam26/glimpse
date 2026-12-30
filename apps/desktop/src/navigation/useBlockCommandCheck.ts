import { useCallback, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { EditorView } from '@codemirror/view'
import { lineActions } from '../editor/lineEdits'
import { completionRange } from '../editor/localSymbols'
import type { BlockContext } from '../editor/blockContext'
import { expandSyntaxSelection } from '../editor/expandSyntaxSelection'
import { isolatedSource, matchesSnapshot } from '../editor/contextSnapshot'
import { canRevealCurrentBlock, selectBlockMatches, selectCurrentBlock } from '../editor/selectCurrentBlock'

export function primaryView(root: HTMLElement | null) {
  const source = root?.querySelector<HTMLElement>('#primary-source .cm-content')
  return source && EditorView.findFromDOM(source)
}

export function showDeclaration(root: HTMLElement | null, path: string, block: BlockContext,
  editor: (action: 'revealCurrentBlock') => void, jump: (line: number, offset?: number) => void) {
  const view = primaryView(root)
  if (!view || view.compositionStarted || !matchesSnapshot(block, path, view.state.doc, true)) return
  const { doc, selection } = view.state
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  const row = doc.line(block.line)
  const offset = range && range.from > row.from && range.from <= row.to &&
    doc.sliceString(row.from, range.from).trim() ? range.from : undefined
  const { head } = selection.main
  if (range && head >= (offset ?? Math.min(row.from, range.from)) && head <= range.to &&
      !block.partial && !block.rangesPartial && canRevealCurrentBlock(view.state, path)) {
    flushSync(() => editor('revealCurrentBlock'))
  }
  jump(block.line, offset)
}

type AvailableCommands = {
  block: boolean
  reveal: boolean
  matches: boolean
  syntax: boolean
  lines?: ReturnType<typeof lineActions>
  complete: boolean
}

export function useBlockCommandCheck(workspace: RefObject<HTMLElement | null>, path: string, supported: boolean, completions: boolean) {
  const [eligible, setEligible] = useState<AvailableCommands>()
  const checkBlockCommands = useCallback((open: boolean) => {
    if (!open) return setEligible(undefined)
    const state = primaryView(workspace.current)?.state
    if (!state) return setEligible(undefined)
    const lines = state.readOnly ? undefined : lineActions(state)
    const complete = completions && !!completionRange(state)
    const reveal = supported && canRevealCurrentBlock(state, path)
    const block = supported && (reveal || !!selectCurrentBlock(state, path))
    const matches = block && !state.selection.main.empty && !!selectBlockMatches(state, path)
    const syntax = supported && !!expandSyntaxSelection(state, path)
    setEligible({ block, reveal, matches, syntax, lines, complete })
  }, [workspace, path, supported, completions])

  function canSelect(text: string, block: BlockContext | null) {
    const canSelectBlock = !!(eligible?.block && block && isolatedSource(path, text, block))
    return {
      lines: eligible?.lines,
      canComplete: !!eligible?.complete,
      canSelectBlock,
      canRevealBlock: canSelectBlock && !!eligible?.reveal && !block?.partial && !block?.rangesPartial,
      canSelectBlockMatches: canSelectBlock && !!eligible?.matches,
      canExpandSyntax: !!eligible?.syntax,
    }
  }

  return { checkingBlock: supported && eligible !== undefined, checkBlockCommands, canSelect }
}

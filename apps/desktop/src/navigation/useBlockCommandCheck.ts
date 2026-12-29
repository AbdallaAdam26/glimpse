import { useCallback, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { EditorView } from '@codemirror/view'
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

export function useBlockCommandCheck(workspace: RefObject<HTMLElement | null>, path: string, supported: boolean) {
  const [eligible, setEligible] = useState<{ block: boolean; reveal: boolean; matches: boolean; syntax: boolean }>()
  const checkBlockCommands = useCallback((open: boolean) => {
    if (!open || !supported) return setEligible(undefined)
    const state = primaryView(workspace.current)?.state
    const reveal = !!state && canRevealCurrentBlock(state, path)
    const block = !!state && (reveal || !!selectCurrentBlock(state, path))
    const matches = block && !state.selection.main.empty && !!selectBlockMatches(state, path)
    const syntax = !!state && !!expandSyntaxSelection(state, path)
    setEligible({ block, reveal, matches, syntax })
  }, [workspace, path, supported])

  function canSelect(text: string, block: BlockContext | null) {
    const canSelectBlock = !!(eligible?.block && block && isolatedSource(path, text, block))
    return {
      canSelectBlock,
      canRevealBlock: canSelectBlock && !!eligible?.reveal && !block?.partial && !block?.rangesPartial,
      canSelectBlockMatches: canSelectBlock && !!eligible?.matches,
      canExpandSyntax: !!eligible?.syntax,
    }
  }

  return { checkingBlock: eligible !== undefined, checkBlockCommands, canSelect }
}

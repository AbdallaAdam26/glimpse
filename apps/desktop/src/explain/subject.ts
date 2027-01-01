import type { Focus } from '../code/CodeView'
import type { BlockContext } from '../editor/blockContext'
import type { OutlineItem } from '../editor/outline'

/** The piece of code the panel is explaining. */
export type Subject = {
  kind: 'file' | 'block' | 'lines'
  title: string
  from: number
  to: number
  code: string
  /** True when the reader highlighted it, rather than just resting the caret there. */
  chosen: boolean
  block: BlockContext | null
}

function between(text: string, from: number, to: number) {
  return text.split(/\r\n?|\n/).slice(from - 1, to).join('\n')
}

/** A lone word is usually someone copying or searching for a name, not asking about it. */
function meaningful(text: string) {
  const code = text.trim()
  return code.length > 2 && !/^[\w$.'"-]+$/.test(code)
}

export function subjectFor(path: string, text: string, focus: Focus, block: BlockContext | null, items: OutlineItem[]): Subject {
  const { selection, line } = focus
  if (selection && meaningful(selection.text)) {
    const { from, to } = selection
    const overlaps = block && from <= block.endLine && to >= block.line
    if (overlaps && from <= block.line && to >= block.endLine) {
      const only = !items.some(item => item.line > block.endLine && item.line <= to || item.line >= from && item.endLine < block.line)
      if (only) return blockSubject(text, block, true)
    }
    const inside = overlaps && from >= block.line && to <= block.endLine
    return {
      kind: 'lines', title: from === to ? 'Line ' + from : 'Lines ' + from + '–' + to,
      from, to, code: selection.text, chosen: true, block: inside ? block : null,
    }
  }
  if (block && line >= block.line && line <= block.endLine) return blockSubject(text, block, false)
  const lines = text.split(/\r\n?|\n/).length
  return { kind: 'file', title: path.split(/[\\/]/).pop() ?? path, from: 1, to: lines, code: text, chosen: false, block: null }
}

function blockSubject(text: string, block: BlockContext, chosen: boolean): Subject {
  return {
    kind: 'block', title: block.name, from: block.line, to: block.endLine,
    code: between(text, block.line, block.endLine), chosen, block,
  }
}

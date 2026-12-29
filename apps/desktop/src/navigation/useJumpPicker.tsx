import { useState } from 'react'
import type { JumpHistoryItem } from '../editor/locationHistory'
import { ranked, type Choice } from './rank'
import { Picker } from './Picker'
import { usePickerRequest } from './useBufferPicker'

function position(line: number, column?: number) {
  return 'L' + line + ' · ' + (column === undefined ? '' : 'C' + column)
}

function rankJumps(choices: Choice[], query: string) {
  const match = /^(?:l(?:ine)?\s*)?(\d+)(?::(\d+))?$/i.exec(query.trim())
  if (!match) return ranked(choices, query)
  const location = position(Number(match[1]), match[2] ? Number(match[2]) : undefined)
  return choices.filter(choice => match[2] ? choice.location === location : choice.location?.startsWith(location))
}

export function useJumpPicker(onRestore: () => void) {
  const { open, close, isCurrent, report, result } = usePickerRequest<JumpHistoryItem[]>()
  const [restored, setRestored] = useState(0)
  const choices = result?.map(({ direction, distance, line, column, excerpt, restore }) => ({
    id: direction + distance,
    title: excerpt || 'Blank line',
    detail: (direction === 'back' ? 'Back' : 'Forward') + ' · ' + distance + (distance === 1 ? ' jump' : ' jumps'),
    location: position(line, column),
    keywords: `line ${line} column ${column} ${line}:${column}`,
    run: () => {
      if (!isCurrent()) return
      if (!restore()) return report?.(null)
      close()
      setRestored(count => count + 1)
      onRestore()
    },
  })) ?? []

  return {
    open, close, restored, onJumpHistory: result === null ? undefined : report,
    picker: report && <Picker title="Jump history" placeholder="Search excerpts or line numbers"
      stacked choices={choices} rank={rankJumps} close={close} busy={result === undefined ? 'Reading jump history…' : undefined}
      error={result === null ? 'Jump history changed. Reopen it to choose a current location.' : undefined}
      empty="No jumps in this file." />,
  }
}

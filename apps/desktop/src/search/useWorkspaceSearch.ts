import { useEffect, useRef, useState } from 'react'
import type { SymbolFilter } from '../editor/symbolFilter'
import { pathFilterError } from '../editor/searchPath'
import { findText } from './findText'
import { findSymbols } from './findSymbols'
import { queryError, type MatchFilters, type SearchReport } from './search'

export function useWorkspaceSearch(id: string | undefined, symbols: boolean) {
  const [query, setQuery] = useState('')
  const [path, setPath] = useState('')
  const [kind, setKind] = useState<SymbolFilter>('all')
  const [options, setOptions] = useState<MatchFilters>({})
  const [results, setResults] = useState<SearchReport>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [index, setIndex] = useState(0)
  const sequence = useRef(0)

  useEffect(() => () => { sequence.current++ }, [id])

  function edit(next: string, filter = path) {
    sequence.current++
    setQuery(next)
    setPath(filter)
    setIndex(0)
    setResults(undefined)
    setError(pathFilterError(filter) ?? (next ? queryError(next) : ''))
    setPending(false)
  }

  function selectMatch(next: number) {
    if (next === index) return
    setError('')
    setIndex(next)
  }

  function changeKind(next: SymbolFilter) {
    setKind(next)
    edit(query)
  }

  function toggle(key: keyof MatchFilters) {
    const next = { ...options }
    if (next[key]) delete next[key]
    else next[key] = true
    setOptions(next)
    edit(query)
  }

  async function submit() {
    if (!id || pending) return
    const problem = pathFilterError(path) ?? queryError(query)
    if (problem) return setError(problem)
    const request = ++sequence.current
    setPending(true)
    setResults(undefined)
    setIndex(0)
    setError('')
    try {
      const { exactName, ...textOptions } = options
      const response = symbols
        ? await findSymbols(id, query, path, kind, options, () => request === sequence.current)
        : await findText(id, query, textOptions, path, () => request === sequence.current)
      if (request === sequence.current) setResults(response)
    } catch (reason) {
      if (request === sequence.current) setError('Couldn’t search this folder. ' + String(reason))
    } finally {
      if (request === sequence.current) setPending(false)
    }
  }

  return { query, edit, path, kind, changeKind, options, toggle, submit, results, error, setError, pending, index, selectMatch }
}

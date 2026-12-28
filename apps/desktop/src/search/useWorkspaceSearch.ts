import { useEffect, useRef, useState } from 'react'
import { workspaceScan } from '../folders/workspaceScan'
import { findSymbols } from './findSymbols'
import { queryError, type Results, type SearchReport } from './search'

export function useWorkspaceSearch(id: string | undefined, symbols: boolean) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchReport>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [index, setIndex] = useState(0)
  const sequence = useRef(0)

  useEffect(() => () => { sequence.current++ }, [id])

  function edit(next: string) {
    sequence.current++
    setQuery(next)
    setIndex(0)
    setResults(undefined)
    setError(next ? queryError(next) : '')
    setPending(false)
  }

  async function submit() {
    if (!id || pending) return
    const problem = queryError(query)
    if (problem) return setError(problem)
    const request = ++sequence.current
    setPending(true)
    setResults(undefined)
    setIndex(0)
    setError('')
    try {
      const response = symbols
        ? await findSymbols(id, query, () => request === sequence.current)
        : await workspaceScan<Results>('search_workspace', { id, query }, () => request === sequence.current)
      if (request === sequence.current) setResults(response)
    } catch (reason) {
      if (request === sequence.current) setError('Couldn’t search this folder. ' + String(reason))
    } finally {
      if (request === sequence.current) setPending(false)
    }
  }

  return { query, edit, submit, results, error, setError, pending, index, setIndex }
}

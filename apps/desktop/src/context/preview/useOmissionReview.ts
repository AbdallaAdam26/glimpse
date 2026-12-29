import { useState } from 'react'

type State = { omitted: Set<number>; review?: 'required' | 'reviewed' }

export function useOmissionReview() {
  const [state, setState] = useState<State>(() => ({ omitted: new Set() }))

  function resetOmissions() {
    setState(current => current.omitted.size || current.review
      ? { omitted: new Set(), review: 'required' }
      : current)
  }

  function setOmitted(omitted: Set<number>) {
    setState(current => ({ ...current, omitted }))
  }

  function acknowledge(checked: boolean) {
    setState(current => ({ ...current, review: checked ? 'reviewed' : 'required' }))
  }

  return { ...state, resetOmissions, setOmitted, acknowledge }
}

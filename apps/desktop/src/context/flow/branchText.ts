import type { BranchFlow } from '../../editor/branchFlow'

export function flowGuide({ form, subject }: BranchFlow) {
  if (form === 'match') return `match ${subject} selects the first matching arm. The wildcard _ handles all other values.`
  if (form === 'switch') return `Yes means ${subject} strictly equals the case value (===). If no case matches, use default.`
  if (form === 'conditional') return 'Trace the returned value. Yes means truthy, No means falsy.'
  return 'Trace Yes or No. Select a node for details.'
}

export function branchText({ form, subject, guards, fallback }: BranchFlow, index: number) {
  const { condition, line, exit } = guards[index]
  const next = guards[index + 1]
  if (form === 'match') {
    const test = `${subject} matches ${condition}`
    const destination = next ? `the next pattern on line ${next.line}` : `the wildcard result on line ${fallback.line}`
    return {
      test,
      explanation: `If ${test}, Yes selects the expression on line ${exit.line}. No leads to ${destination}.`,
      chosen: `This expression supplies the result when ${test}.`,
    }
  }
  if (form === 'switch') {
    const test = `${subject} === ${condition}`
    const destination = next ? `the next case on line ${next.line}` : `the default exit on line ${fallback.line}`
    return {
      test,
      explanation: `If ${test}, Yes takes the exit on line ${exit.line}. No leads to ${destination}.`,
      chosen: `This exit is taken when ${test}.`,
    }
  }
  if (form === 'conditional') return {
    test: condition,
    explanation: 'Yes selects the first value when the condition is truthy. No selects the second when it is falsy.',
    chosen: 'The value of this expression is returned when the condition is truthy.',
  }
  const destination = next ? 'the next condition' : 'the fallback'
  return {
    test: condition,
    explanation: `Yes takes the exit on line ${exit.line}. No leads to ${destination} on line ${(next ?? fallback).line}.`,
    chosen: `The Yes branch from line ${line} leads to this exit.`,
  }
}

export function fallbackText({ form, subject }: BranchFlow) {
  if (form === 'match') return `The wildcard _ selects this expression when ${subject} matches no earlier pattern.`
  if (form === 'switch') return `The default exit is taken when no case strictly matches ${subject}.`
  if (form === 'conditional') return 'The value of this expression is returned when the condition is falsy.'
  return 'This is the fallback when all conditions are false.'
}

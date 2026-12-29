import type { BranchFlow } from '../../editor/branchFlow'

function pythonStatement(exit: BranchFlow['fallback']) {
  return exit.kind === 'throw' ? 'raise statement' : 'return statement'
}

export function flowGuide({ form, subject }: BranchFlow) {
  if (form === 'jsonParse') return 'Yes returns the parsed value, including null. No means parsing threw and the catch block returns its fallback.'
  if (form === 'pythonMatch') return `match ${subject} selects the first matching case. The wildcard “case _:” handles all other values.`
  if (form === 'match') return `match ${subject} selects the first matching arm. The wildcard _ handles all other values.`
  if (form === 'switch') return `Yes means ${subject} strictly equals the case value (===). If no case matches, use default.`
  if (form === 'conditional') return 'Trace the returned value. Yes means truthy, No means falsy.'
  return 'Trace Yes or No. Select a node for details.'
}

export function bindingText(guard: BranchFlow['guards'][number], index: number) {
  const next = guard.before?.[index + 1]
  return next ? `The next declaration is on line ${next.line}.` : `The next condition is on line ${guard.line}.`
}

export function branchText({ form, subject, guards, fallback }: BranchFlow, index: number, reason?: string) {
  const { condition, line, exit } = guards[index]
  if (form === 'jsonParse') return {
    test: condition + ' returned normally',
    noTest: condition + ' threw',
    explanation: `The call on line ${line} runs once. A normal return takes Yes, even for null or false. A throw leads to the catch return on line ${fallback.line}.`,
    chosen: 'This statement returns the value from that same parse call, including a valid JSON null.',
  }
  const next = guards[index + 1]
  if (form === 'match' || form === 'pythonMatch') {
    const python = form === 'pythonMatch'
    const test = `${subject} matches ${condition}`
    const result = python ? pythonStatement(exit) : 'expression'
    const wildcard = python ? `the ${pythonStatement(fallback)} in “case _:”` : 'the wildcard result'
    const destination = next ? `the next pattern on line ${next.line}` : `${wildcard} on line ${fallback.line}`
    return {
      test,
      explanation: `If ${test}, Yes selects the ${result} on line ${exit.line}. No leads to ${destination}.`,
      chosen: python ? `This case uses the ${result} when ${test}.` : `This expression supplies the result when ${test}.`,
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
  const binding = next?.before?.[0]
  const yes = reason ?? `Yes takes the exit on line ${exit.line}.`
  const destination = binding ? 'the declaration' : next ? 'the next condition' : 'the fallback'
  return {
    test: condition,
    explanation: `${yes} No leads to ${destination} on line ${(binding ?? next ?? fallback).line}.`,
    chosen: `The Yes branch from line ${line} leads to this exit.`,
  }
}

export function fallbackText({ form, subject, fallback }: BranchFlow) {
  if (form === 'jsonParse') return `The catch block returns this literal when parsing ${subject} throws.`
  if (form === 'pythonMatch') return `The wildcard “case _:” uses this ${pythonStatement(fallback)} when ${subject} matches no earlier pattern.`
  if (form === 'match') return `The wildcard _ selects this expression when ${subject} matches no earlier pattern.`
  if (form === 'switch') return `The default exit is taken when no case strictly matches ${subject}.`
  if (form === 'conditional') return 'The value of this expression is returned when the condition is falsy.'
  return 'This is the fallback when all conditions are false.'
}

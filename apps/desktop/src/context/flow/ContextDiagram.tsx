import { type ReactNode, useState } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import { sliceSource } from '../../editor/sourceRanges'
import { BlockDiagram } from '../../editor/diagram/BlockDiagram'
import type { EvidenceHandlers } from '../useEvidenceLine'
import { Callers } from '../Callers'
import type { WorkspaceFile } from '../../search/search'
import { Dependencies } from './Dependencies'
import type { Position } from './useCallPathReturn'
import { CallerMap } from './CallerMap'
import { CallPath } from './CallPath'
import { isPython, isRust } from '../../editor/languages'
import type { diagramViews } from './diagramViews'
import { diagramKeys } from './diagramKeys'
import { BranchFlow } from './BranchFlow'
import './flow.css'

type Props = {
  customView?: { name: string; content: ReactNode }
  resume?: Position
  evidence?: Pick<EvidenceHandlers, 'flow' | 'relationships' | 'callPath' | 'callers'>
  workspace?: WorkspaceFile
  block: BlockContext
  views: NonNullable<ReturnType<typeof diagramViews>>
  path: string
  text: string
  jump: (line: number) => void
  follow: (target: number, origin: number, offset?: number) => void
}

function conditionLabels(block: BlockContext, guards: NonNullable<BlockContext['branchFlow']>['guards'], path: string, text: string) {
  const form = block.branchFlow?.form
  if (form === 'jsonParse') return guards.map(({ condition }) => 'Did ' + condition + ' return normally?')
  if (form === 'switch' || form === 'pythonMatch') return guards.map(({ condition }) => 'case ' + condition + ':')
  if (form === 'conditional' || form === 'match') return guards.map(({ condition }) => condition)
  if (isRust(path)) return guards.map(({ condition }) => 'if ' + condition)
  if (!isPython(path)) return guards.map(({ condition }) => 'if (' + condition + ')')
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  const lines = range ? sliceSource(text, range).split(/\r\n?|\n/) : []
  return guards.map(({ line, condition }) => {
    const source = lines[line - (range?.line ?? block.line)]
    const keyword = source?.trimStart().match(/^elif\b/) ? 'elif' : 'if'
    return keyword + ' ' + condition + ':'
  })
}

export function ContextDiagram({ customView, resume, path, text, views, workspace, evidence, ...props }: Props) {
  const { branches, initial } = views
  const choices = customView ? [...views.choices, customView.name] : views.choices
  const [selected, show] = useState<{ block: BlockContext; view: string } | undefined>(() =>
    resume && choices.includes(resume.view) ? { block: props.block, view: resume.view } : undefined)
  const view = selected?.block === props.block ? selected.view : initial

  function content() {
    if (customView && view === customView.name) return customView.content
    if (view === 'Callers') return <CallerMap {...props} resume={resume?.view === 'Callers' ? resume : undefined}
      onEvidenceLine={evidence?.callers} incoming={views.incoming} />
    if (view === 'Dependencies' && workspace) return <Dependencies workspace={workspace} path={path}
      block={props.block} jump={props.jump} />
    if (view === 'Call path') return <CallPath {...props} onEvidenceLine={evidence?.callPath} path={path} text={text} />
    if (view === 'Flow' && branches) return <BranchFlow onEvidenceLine={evidence?.flow}
      text={text} flow={branches} path={path} block={props.block} jump={props.jump}
      conditions={conditionLabels(props.block, branches.guards, path, text)} />
    const relationships = <BlockDiagram {...props} onEvidenceLine={evidence?.relationships} />
    if (!props.block.callers?.length || !(isPython(path) || isRust(path))) return relationships
    return <div className="relationships-with-callers">
      {relationships}
      <Callers block={props.block} follow={props.follow} />
    </div>
  }

  return <>
    {choices.length > 1 && <div className="diagram-choice" role="group" aria-label="Diagram type" onKeyDown={event => diagramKeys(event)}>
      {choices.map(choice => <button key={choice} className="action" aria-pressed={view === choice}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true })
          show({ block: props.block, view: choice })
        }}>{choice}</button>)}
    </div>}
    {content()}
  </>
}

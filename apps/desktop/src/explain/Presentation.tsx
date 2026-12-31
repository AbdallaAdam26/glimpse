import { useMemo, type ComponentProps, type ReactNode } from 'react'
import { useReaderPreferences } from '../useReaderSettings'
import { InspectorDiagram } from '../context/flow/InspectorDiagram'
import { Editorial } from './Editorial'
import { Visual } from './Visual'
import { Example, exampleFor } from './Example'
import './presentation.css'

type Props = ComponentProps<typeof InspectorDiagram> & { selection?: ReactNode }

export function Presentation({ selection, ...props }: Props) {
  const { explainStyle } = useReaderPreferences()
  const { path, text, block, jump, expand, views, fromLine, toLine } = props
  const model = useMemo(() => exampleFor(path, text, block), [path, text, block])
  const expiryLines = model?.kind === 'expiry' ? model.lines : undefined
  const shared = { path, text, block, jump, expiryLines }
  const visual = explainStyle === 'visual'
  const interactive = explainStyle === 'interactive' && !!model
  return <div className="explain-presentation" data-style={explainStyle}>
    {selection ?? <Editorial {...shared} compact={visual || interactive} />}
    {visual && (views?.branches && expand
      ? <Visual {...shared} fromLine={fromLine} toLine={toLine} expand={() => expand('Flow')} />
      : <InspectorDiagram {...props} />)}
    {interactive && model && <Example model={model} jump={jump} />}
    {explainStyle === 'interactive' && !model && <p className="example-unavailable">
      No verified example for this code. Showing the written explanation.
    </p>}
  </div>
}

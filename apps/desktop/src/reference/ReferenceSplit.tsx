import { useState } from 'react'
import type { Settings } from '../readerSettings'
import { WorkspacePicker } from '../navigation/WorkspacePicker'
import { ReferencePane } from './ReferencePane'
import { SplitHandle } from './SplitHandle'
import './reference.css'

type Props = {
  id: string
  path: string
  current: string
  choosing: boolean
  dismiss: () => void
  focus: () => void
  settings: Settings
}

export function ReferenceSplit({ id, path, current, choosing, dismiss, focus, settings }: Props) {
  const [relativePath, select] = useState('')
  const [size, resize] = useState(55)

  return <>
    {choosing && <WorkspacePicker title="Open reference file" id={id} current={current} close={dismiss} select={select} />}
    {relativePath && <>
      <SplitHandle size={size} change={resize} />
      <ReferencePane key={relativePath} id={id} path={path} relativePath={relativePath}
        size={100 - size} settings={settings} close={() => { select(''); focus() }} />
    </>}
  </>
}

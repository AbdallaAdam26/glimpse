import { useState } from 'react'
import type { Settings } from '../readerSettings'
import { WorkspacePicker } from '../navigation/WorkspacePicker'
import type { useReference } from './ReferenceLink'
import { ReferencePane } from './ReferencePane'
import { SplitHandle } from './SplitHandle'
import './reference.css'

type Props = {
  id: string
  path: string
  current: string
  reference: ReturnType<typeof useReference>
  focus: () => void
  settings: Settings
}

export function ReferenceSplit({ id, path, current, reference, focus, settings }: Props) {
  const { request, choosing, choose, open, close } = reference
  const [size, resize] = useState(55)

  return <>
    {choosing && <WorkspacePicker title="Open reference file" id={id} current={current}
      close={() => choose(false)} select={relativePath => open({ kind: 'file', relativePath })} />}
    {request && <>
      <SplitHandle size={size} change={resize} />
      <ReferencePane key={request.destination.relativePath} current={current} id={id} path={path} request={request} settled={reference.settled}
        size={100 - size} settings={settings} refresh={() => open(request.destination)}
        close={() => { close(); focus() }} />
    </>}
  </>
}

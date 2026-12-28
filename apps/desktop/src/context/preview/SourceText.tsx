import { Fragment } from 'react'

export function SourceText({ source, label }: { source: string; label: string }) {
  const parts = source.split(/\r(?!\n)/)
  return <pre tabIndex={0} aria-label={label}>
    {parts.map((part, index) => <Fragment key={index}>
      {index > 0 && <>{'\r'}<br /></>}{part}
    </Fragment>)}
  </pre>
}

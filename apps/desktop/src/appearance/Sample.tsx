import type { ReactNode } from 'react'
import type { CodeKey } from './tokenStyles'
import './sample.css'

function token(key: CodeKey, text: string) {
  return <span style={{
    color: `var(--${key})`,
    fontWeight: `var(--${key}-weight)`,
    fontStyle: `var(--${key}-style)`,
  }}>{text}</span>
}

export function Sample() {
  const lines: ReactNode[] = [
    token('comment', '// Use a fallback for empty titles'),
    <>{token('keyword', 'function')} {token('function', 'title')}({token('variable', 'page')}: {token('type', 'Page')}) {'{'}</>,
    <>  {token('keyword', 'const')} {token('variable', 'name')} {token('operator', '=')} {token('variable', 'page')}.{token('property', 'name')}</>,
    <>  {token('keyword', 'if')} (<span style={{ background: 'var(--selection)' }}>{token('variable', 'name')}.{token('property', 'length')}</span> {token('operator', '===')} {token('number', '0')}) {'{'}</>,
    <>    {token('keyword', 'return')} {token('string', '"Untitled"')}</>,
    '  }',
    <>  {token('keyword', 'return')} {token('function', 'format')}({token('variable', 'name')}, {token('constant', 'true')})</>,
    '}',
  ]
  return <div className="appearance-sample" aria-label="Sample code" role="region">
    <div>
      <div className="sample-caption">Preview.ts</div>
      <pre>{lines.map((line, index) => <div key={index}><small>{index + 1}</small>{line}</div>)}</pre>
      <div className="sample-diagram"><span>title</span><i /><span>format</span></div>
    </div>
  </div>
}

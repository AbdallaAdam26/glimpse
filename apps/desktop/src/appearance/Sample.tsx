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

function punctuation(text: string) {
  return token('punctuation', text)
}

export function Sample() {
  const lines: ReactNode[] = [
    <>{token('keyword', 'class')} {token('class', 'Page')} {punctuation('{')} {token('property', 'name')} {token('operator', '=')} {token('string', '""')} {punctuation('}')}</>,
    token('comment', '// Use a fallback for empty titles'),
    <>{token('keyword', 'function')} {token('function', 'title')}{punctuation('(')}{token('parameter', 'page')}{punctuation(':')} {token('type', 'Page')}{punctuation(')')} {punctuation('{')}</>,
    <>  {token('keyword', 'const')} {token('variable', 'name')} {token('operator', '=')} {token('variable', 'page')}{punctuation('.')}{token('property', 'name')}</>,
    <>  {token('keyword', 'if')} {punctuation('(')}<span style={{ background: 'var(--selection)' }}>{token('variable', 'name')}{punctuation('.')}{token('property', 'length')}</span> {token('operator', '===')} {token('number', '0')}{punctuation(')')} {punctuation('{')}</>,
    <>    {token('keyword', 'return')} {token('string', '"Untitled"')}</>,
    <>  {punctuation('}')}</>,
    <>  {token('keyword', 'return')} {token('function', 'format')}{punctuation('(')}{token('variable', 'name')}{punctuation(',')} {token('constant', 'true')}{punctuation(')')}</>,
    punctuation('}'),
  ]
  return <div className="appearance-sample" aria-label="Sample code" role="region">
    <div>
      <div className="sample-caption">Preview.ts</div>
      <pre>{lines.map((line, index) => <div key={index}><small>{index + 1}</small>{line}</div>)}</pre>
      <div className="sample-diagram"><span>title</span><i /><span>format</span></div>
    </div>
  </div>
}

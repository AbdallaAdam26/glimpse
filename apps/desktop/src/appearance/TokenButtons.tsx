import type { TokenStyle } from './tokenStyles'

type Props = { label: string; style: TokenStyle; change: (value: TokenStyle) => void }

export function TokenButtons({ label, style, change }: Props) {
  return <div className="token-buttons" role="group" aria-label={label + ' font style'}>
    <button type="button" aria-label={'Bold ' + label} aria-pressed={style.bold} title={'Bold ' + label}
      onClick={() => change({ ...style, bold: !style.bold })}><b>B</b></button>
    <button type="button" aria-label={'Italic ' + label} aria-pressed={style.italic} title={'Italic ' + label}
      onClick={() => change({ ...style, italic: !style.italic })}><i>I</i></button>
  </div>
}

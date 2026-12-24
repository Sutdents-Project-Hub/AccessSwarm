import type { Dictionary } from '../../i18n'

export type LitKey = 'Tab' | 'Shift' | 'Enter'
interface Key { x: number; y: number; w: number; label?: string; key?: LitKey }

const unit = 48
const wide = { columns: 15, rows: 4 }
const compact = { columns: 7.5, rows: 1 }

function row(y: number, start: number, letters: string): Key[] {
  return [...letters].map((label, index) => ({ x: start + index, y, w: 1, label }))
}
const wideKeys: Key[] = [
  { x: 0, y: 0, w: 2, key: 'Tab' }, ...row(0, 2, 'QWERTYUIOP'), { x: 12, y: 0, w: 1, label: '[' }, { x: 13, y: 0, w: 2, label: '' },
  { x: 0, y: 1, w: 2.25, label: '' }, ...row(1, 2.25, 'ASDFGHJKL;'), { x: 12.25, y: 1, w: 2.75, key: 'Enter' },
  { x: 0, y: 2, w: 2.75, key: 'Shift' }, ...row(2, 2.75, 'ZXCVBNM,./'), { x: 12.75, y: 2, w: 2.25, label: '' },
  { x: 0, y: 3, w: 1.5, label: '' }, { x: 1.5, y: 3, w: 1.25, label: '' }, { x: 2.75, y: 3, w: 1.5, label: '' }, { x: 4.25, y: 3, w: 6, label: '' },
  { x: 10.25, y: 3, w: 1.5, label: '' }, { x: 11.75, y: 3, w: 1.25, label: '' }, { x: 13, y: 3, w: 2, label: '' },
]
const compactKeys: Key[] = [
  { x: 0, y: 0, w: 2.25, key: 'Tab' }, { x: 2.25, y: 0, w: 2.5, key: 'Shift' }, { x: 4.75, y: 0, w: 2.75, key: 'Enter' },
]

function Glyph({ name, x, y }: { name: LitKey; x: number; y: number }) {
  const shape = name === 'Tab' ? 'M0 6h15m-6-6 6 6-6 6M19 0v12' : name === 'Enter' ? 'M18 0v7H2m6-6L2 7l6 6' : 'M9 0 0 9h5v6h8V9h5z'
  return <path d={shape} transform={'translate(' + x + ' ' + y + ')'} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/>
}

/**
 * The drawn keyboard. Keys light up when the visitor presses the real ones.
 * Tab, Shift + Tab and Enter are also buttons, for screens without a keyboard.
 */
export function Keyboard({ lit, invite, small, onPress, t }: {
  lit: ReadonlySet<LitKey>; invite?: LitKey; small?: boolean
  onPress: (key: 'Tab' | 'ShiftTab' | 'Enter') => void; t: Dictionary
}) {
  const { columns, rows } = small ? compact : wide
  const width = columns * unit
  const height = rows * unit + 6
  const keys = small ? compactKeys : wideKeys
  const names: Record<LitKey, string> = { Tab: t.home.tab, Shift: t.home.back, Enter: t.home.enter }
  return <div className="keyboard" role="group" aria-label={t.home.keyboard}>
    <svg viewBox={'0 0 ' + width + ' ' + height} aria-hidden="true" focusable="false">
      {keys.map((key) => {
        const down = key.key !== undefined && lit.has(key.key)
        const left = key.x * unit + 3
        const top = key.y * unit + 3
        const size = key.w * unit - 6
        const classes = ['keycap', key.key && 'keycap-live', down && 'keycap-down', invite && key.key === invite && 'keycap-invite'].filter(Boolean).join(' ')
        return <g key={key.x + '-' + key.y} className={classes}>
          <rect className="keycap-side" x={left} y={top + 4} width={size} height={unit - 6} rx="8"/>
          <g className="keycap-top">
            <rect x={left} y={top} width={size} height={unit - 8} rx="8"/>
            {key.key ? <>
              <Glyph name={key.key} x={left + 12} y={top + 13}/>
              <text x={left + 40} y={top + 26} fontSize="17" fontWeight="700">{key.key}</text>
            </> : <text className="keycap-letter" x={left + size / 2} y={top + 26} fontSize="15" textAnchor="middle">{key.label}</text>}
          </g>
        </g>
      })}
    </svg>
    {keys.filter((key) => key.key).map((key) => <button key={key.key} type="button" className="keyboard-hit"
      style={{ left: key.x * unit / width * 100 + '%', top: key.y * unit / height * 100 + '%', width: key.w * unit / width * 100 + '%', height: unit / height * 100 + '%' }}
      aria-label={names[key.key!] + ', ' + (key.key === 'Tab' ? t.home.tabHint : key.key === 'Shift' ? t.home.backHint : t.home.enter)}
      onClick={() => onPress(key.key === 'Shift' ? 'ShiftTab' : key.key!)}/>)}
  </div>
}

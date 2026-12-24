import type { Rect } from './protocol'

export interface Stop { selector: string; rect: Rect; repaired?: boolean }
export type MarkTone = 'open' | 'fixed' | 'fail' | 'ask'
export interface Mark { selector: string; rect: Rect; tone: MarkTone; label?: string; skipped?: boolean }

interface Point { x: number; y: number }
const radius = 14
/** Room beside the page, in page pixels, so dots sit next to a control instead of on its first letter. */
export const gutter = 18

/** Dots sit left of their control, or on its corner when a neighbour in the same row is in the way. */
function besideStart(stops: Stop[], width: number): Point[] {
  return stops.map(({ rect: { x, y, height } }) => {
    const middle = y + height / 2
    const crowded = stops.some(({ rect }) => rect.x < x && rect.x + rect.width > x - radius * 2 - 4 && rect.y < middle && rect.y + rect.height > middle
      && rect.x + rect.width <= x + 2)
    return crowded ? { x: x + 3, y } : { x: Math.min(width - radius, Math.max(1, x - radius - 4)), y: middle }
  })
}

/** Dots in one column beyond every control. Controls that share a row get dots next to each other. */
function besideEnd(stops: Stop[], width: number): Point[] {
  const column = Math.min(width - 1, Math.max(0, ...stops.map(({ rect }) => rect.x + rect.width)) + radius + 16)
  const points = stops.map(({ rect }) => ({ x: column, y: rect.y + rect.height / 2 }))
  for (let index = points.length - 2; index >= 0; index--) {
    if (Math.abs(points[index].y - points[index + 1].y) < radius * 2) points[index].x = points[index + 1].x - radius * 2 - 7
  }
  return points
}

/** Rough width of a tag, so it can be kept inside the page. Wide scripts take about twice the room. */
const tagWidth = (text: string) => 30 + [...text].reduce((sum, letter) => sum + (letter > '\u2e80' ? 17 : 9.2), 0)

/** Above the control. A tag wider than its control also clears the control's own words. */
function tagPlace({ rect, label = '' }: Mark, width: number, atStart: boolean) {
  const wide = tagWidth(label)
  const left = Math.max(0, atStart ? Math.min(rect.x - 6, width - 4 - wide) : Math.min(rect.x + rect.width + 4, width - 4) - wide)
  return { left, top: Math.max(2, rect.y - (wide > rect.width * 0.8 ? 37 : 24)), maxWidth: width - left }
}

/** A gentle bow to the left, or a wide jump around a control that Tab passes over. */
function curve(from: Point, to: Point, jumped: Mark | undefined, rows: { from: Rect; to: Rect }): string {
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  // Neighbours in one row, and the way back to the next row: run along the gap above, not through words.
  const gap = rows.to.y - 9
  if (!jumped && to.x > from.x + 40 && Math.abs(rows.to.y - rows.from.y) < 20) {
    return `M${from.x} ${from.y}Q${from.x} ${gap} ${from.x + 18} ${gap}H${to.x - 16}Q${to.x} ${gap} ${to.x} ${to.y}`
  }
  if (!jumped && to.x < from.x - 40 && gap > from.y) {
    return `M${from.x} ${from.y}V${gap - 12}Q${from.x} ${gap} ${from.x - 12} ${gap}H${to.x + 14}Q${to.x} ${gap} ${to.x} ${to.y}`
  }
  const bow = jumped ? Math.max(-8, Math.min(from.x, to.x, jumped.rect.x) - 54)
    : Math.max(-8, Math.min(from.x, to.x) - Math.min(26, distance * 0.16))
  const lean = (to.y - from.y) * (jumped ? 0.12 : 0.25)
  return `M${from.x} ${from.y}C${bow} ${from.y + lean} ${bow} ${to.y - lean} ${to.x} ${to.y}`
}

/**
 * The signature picture: numbered dots where Tab lands, joined by a line.
 * Working and broken parts differ by line style and shape as well as colour.
 */
export function FocusPath({ stops, marks, width, height, moving, side = 'start', tagsAtStart = false }: {
  stops: Stop[]; marks: Mark[]; width: number; height: number
  /** `end` lines the dots up on the far side, so two versions of one page can be compared at a glance. */
  side?: 'start' | 'end'
  /** Keeps tags readable when the far half of the page is covered. */
  tagsAtStart?: boolean
  /** Draws the newest part of the line instead of showing it at once. */
  moving?: boolean
}) {
  const points = side === 'start' ? besideStart(stops, width) : besideEnd(stops, width)
  const between = (from: Point, to: Point) => marks.find((mark) => {
    if (!mark.skipped || mark.tone === 'fixed') return false
    const middle = mark.rect.y + mark.rect.height / 2
    return middle > Math.min(from.y, to.y) && middle < Math.max(from.y, to.y)
  })
  return <>
    <svg className="focus-path" viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true" focusable="false">
      {marks.map((mark) => {
        const { rect } = mark
        const box = { x: rect.x - 7, y: rect.y - 7, width: rect.width + 14, height: rect.height + 14, rx: 12 }
        return <g key={'mark ' + mark.selector} className={'mark mark-' + mark.tone}>
          <rect className="mark-under" {...box}/><rect className="mark-line" {...box}/>
        </g>
      })}
      {side === 'end' && stops.map(({ selector, rect }, index) => {
        let last = index
        while (last + 1 < points.length && points[last + 1].x > points[last].x) last++
        const start = Math.max(rect.x + rect.width, ...stops.slice(index, last + 1).map((stop) => stop.rect.x + stop.rect.width)) + 5
        const end = points[index].x - radius - 2
        const follows = index > 0 && points[index - 1].x < points[index].x
        return !follows && end - start > 4 && <path key={'lead ' + selector} className="leader" d={`M${start} ${points[index].y}H${end}`}/>
      })}
      {points.slice(1).map((point, index) => {
        const from = points[index]
        const jumped = side === 'start' ? between(from, point) : undefined
        const shape = side === 'start' ? curve(from, point, jumped, { from: stops[index].rect, to: stops[index + 1].rect }) : `M${from.x} ${from.y}L${point.x} ${point.y}`
        const newest = moving && index === points.length - 2
        return <g key={stops[index].selector + stops[index + 1].selector} className={'hop-line' + (jumped ? ' hop-jump' : '') + (newest ? ' hop-new' : '')}>
          <path className="hop-under" d={shape} pathLength={jumped ? undefined : 1}/><path className="hop-line-top" d={shape} pathLength={jumped ? undefined : 1}/>
        </g>
      })}
      {points.map((point, index) => <g key={stops[index].selector} className={'dot' + (stops[index].repaired ? ' dot-repaired' : '') + (moving && index === points.length - 1 ? ' dot-new' : '')}
        transform={`translate(${point.x} ${point.y})`}>
        <circle className="dot-back" r={radius + 2.5}/><circle className="dot-face" r={radius}/>
        <text y="5" textAnchor="middle" fontSize={index > 8 ? 13 : 15} fontWeight="700">{index + 1}</text>
      </g>)}
    </svg>
    {marks.filter((mark) => mark.label).map((mark) => <div key={mark.selector} className={'mark-tag mark-tag-' + mark.tone} style={tagPlace(mark, width, tagsAtStart)}>{mark.label}</div>)}
  </>
}

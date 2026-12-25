import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { BadgeCheck, Check, Crosshair, Download, FileDown, Footprints, Hand, Play, RotateCcw, Sparkles, TriangleAlert, X } from 'lucide-react'
import { useText } from '../../i18n'
import type { Barrier, BarrierKind, ManualCheck, Outcome, Step, TaskResult } from '../../engine/contracts'
import { lookupSite } from '../../sites'
import { BarrierPicture } from '../art/Barriers'
import { Keyboard } from '../art/Keyboard'
import { download, useMedia, useWidth } from '../hooks'
import { PageWindow } from '../parts'
import { FocusPath, gutter } from '../preview/FocusPath'
import type { Mark } from '../preview/FocusPath'
import { PagePreview } from '../preview/PagePreview'
import type { PagePreviewHandle } from '../preview/PagePreview'
import type { PageSource } from '../preview/frame'
import type { ReplayStep, ViewLayout } from '../preview/protocol'
import { Link, ScreenTitle } from '../router'
import { crowdedAt, isKeyboardKind } from '../run/director'
import { replaySteps } from '../run/RunStage'
import { addDescriptions, saveRun, updateRun } from '../run/store'
import type { RunSession } from '../run/store'
import { Author } from '../run/SwarmBoard'
import type { Card } from '../run/types'
import { drawnLater, labelText, personText, problemTitle, reasonText, sortChecks, strategyText } from '../run/words'
import { CodeChange, NoPage, RunProblem, useSession } from './Run'
import { ownPageId } from '../run/store'
import { useExport } from '../run/own-files'

/** Steps that passed, up to the first failure, so each side shows how far a keyboard gets. */
function reachedSteps(outcome: Outcome, results: TaskResult[]): ReplayStep[] {
  const [task] = outcome.tasks
  const result = results.find((entry) => entry.taskId === task?.id)
  if (!task || !result || outcome.tasks.length > 1) return []
  const stop = result.steps.findIndex((step) => !step.pass)
  return replaySteps(stop < 0 ? task.steps : task.steps.slice(0, stop))
}

/** One request to show a place. Asking twice for the same place is two requests. */
interface Place { selector: string }

function Side({ source, order, marks, steps, watch, title, width, height, side, onLayout }: {
  side: 'start' | 'end'
  source: PageSource; order: string[]; marks: Omit<Mark, 'rect'>[]; steps: ReplayStep[]; watch: string[]; title: string; width: number; height: number
  onLayout: (layout: ViewLayout) => void
}) {
  return <PagePreview source={source} title={title} pageWidth={width} minHeight={height} still watch={watch} replayed={steps} className="page-scroller-full"
    onMessage={(message) => { if (message.type === 'layout') onLayout(message) }}
    overlay={(layout, size) => <FocusPath {...size} side={side} tagsAtStart={side === 'start'}
      stops={order.flatMap((selector) => {
        const rect = layout.watched[selector]?.rect
        return rect ? [{ selector, rect, repaired: marks.some((mark) => mark.selector === selector && mark.tone === 'fixed') }] : []
      })}
      marks={marks.flatMap((mark) => {
        const rect = layout.watched[mark.selector]?.rect
        return rect ? [{ ...mark, rect }] : []
      })}/>}/>
}

/** Both versions with a divider between them. When no code was changed there is one page to look at, and no divider. */
function Compare({ session, outcome, place: wanted }: { session: RunSession; outcome: Outcome; place?: Place }) {
  const t = useText()
  const shown = wanted?.selector
  const changed = outcome.diff !== ''
  const [split, setSplit] = useState(changed ? 50 : 0)
  const box = useRef<HTMLDivElement>(null)
  const available = useWidth(box)
  const width = Math.round(Math.min(880, Math.max(340, available / 1.05)))
  const [handleAt, setHandleAt] = useState<number>()
  const [tallest, setTallest] = useState({ width: 0, height: 0 })
  const { mode } = session.source
  const barriers = useMemo(() => new Map([...outcome.events.flatMap((event) => event.type === 'explorer.completed' ? event.data.barriers : []), ...outcome.remaining]
    .map((barrier) => [barrier.id, barrier])), [outcome])
  const watch = useMemo(() => [...new Set([
    ...outcome.beforeInspection.order.map((node) => node.selector), ...outcome.afterInspection.order.map((node) => node.selector),
    ...[...barriers.values()].map((barrier) => barrier.selector), ...outcome.manualChecks.flatMap((check) => check.selector ?? []),
  ])], [outcome, barriers])
  const beforeSource = useMemo(() => ({ html: session.source.html, mode }), [session.source.html, mode])
  const afterSource = useMemo(() => ({ html: outcome.html, mode }), [outcome.html, mode])
  const beforeOrder = outcome.beforeInspection.order.map((node) => node.selector)
  const afterOrder = outcome.afterInspection.order.map((node) => node.selector)
  const beforeSteps = useMemo(() => reachedSteps(outcome, outcome.before), [outcome])
  const afterSteps = useMemo(() => reachedSteps(outcome, outcome.after), [outcome])
  const started = outcome.events.find((event) => event.type === 'explorer.completed')?.data.barriers ?? []
  const left = new Set(outcome.remaining.map((barrier) => barrier.id))
  const crowded = started.length > crowdedAt
  const drawn = (barrier: Barrier) => !crowded || isKeyboardKind(barrier.kind) || barrier.selector === shown
  const beforeMarks = started.filter(drawn).map((barrier) => ({
    selector: barrier.selector, tone: 'open' as const, label: crowded && barrier.selector !== shown ? undefined : problemTitle(t, barrier), skipped: isKeyboardKind(barrier.kind) && !beforeOrder.includes(barrier.selector),
  }))
  const afterMarks: Omit<Mark, 'rect'>[] = [
    ...started.filter((barrier) => !left.has(barrier.id)).map((barrier) => ({ selector: barrier.selector, tone: 'fixed' as const })),
    ...outcome.remaining.filter(drawn).map((barrier) => ({ selector: barrier.selector, tone: 'open' as const,
      label: barrier.selector === shown || !crowded && !started.some((entry) => entry.id === barrier.id) ? problemTitle(t, barrier) : undefined, skipped: isKeyboardKind(barrier.kind) && !afterOrder.includes(barrier.selector) })),
    ...outcome.manualChecks.flatMap((check) => check.selector ? [{ selector: check.selector, tone: 'ask' as const, label: check.selector === shown ? t.run.person : undefined }] : []),
  ]
  const focus = shown ?? outcome.remaining[0]?.selector ?? started[0]?.selector
  const [seen, setSeen] = useState<ViewLayout>()
  useEffect(() => { if (wanted) setSplit(0) }, [wanted])
  // Many pages keep everything on the left. The divider starts there, so both sides show something.
  const [moved, setMoved] = useState(false)
  const settle = (layout: ViewLayout) => {
    const rects = moved || shown ? [] : started.flatMap((barrier) => layout.watched[barrier.selector]?.rect ?? [])
    if (!rects.length) return
    const middle = (Math.min(...rects.map((rect) => rect.x)) + Math.max(...rects.map((rect) => rect.x + rect.width))) / 2
    const at = (middle + gutter) / (width + gutter * 2) * 100
    setSplit(at < 38 ? Math.max(25, Math.round(at / 5) * 5) : 50)
  }
  const fit = (layout: ViewLayout) => setTallest((now) => ({ width, height: now.width === width ? Math.max(now.height, layout.height) : layout.height }))
  const place = (layout: ViewLayout) => {
    fit(layout)
    if (changed) settle(layout)
    const rect = focus ? layout.watched[focus]?.rect : undefined
    if (rect) setHandleAt((rect.y + rect.height / 2) * available / (width + gutter * 2))
    setSeen(layout)
  }
  // A long page scrolls inside its window, and on a small screen that window is taller than the screen. Both move, once per request.
  const done = useRef<Place>(undefined)
  useLayoutEffect(() => {
    const view = box.current
    const spot = wanted && seen?.watched[wanted.selector]?.rect
    if (!view || !spot || !wanted || done.current === wanted) return
    const middle = (spot.y + spot.height / 2) * available / (width + gutter * 2)
    // The page is still growing to its full height.
    if (view.scrollHeight < middle) return
    done.current = wanted
    view.scrollTop = middle - Math.min(view.clientHeight, innerHeight) / 2
    scrollBy({ top: view.getBoundingClientRect().top + middle - view.scrollTop - innerHeight / 2, behavior: 'instant' })
  }, [wanted, seen, tallest, available, width])
  // A long page scrolls inside its window, so a keyboard needs a way in.
  const [scrolls, setScrolls] = useState(false)
  useEffect(() => { if (box.current) setScrolls(box.current.scrollHeight > box.current.clientHeight + 1) }, [tallest, available])
  return <div className="compare" ref={box} {...(scrolls && { tabIndex: 0, role: 'group', 'aria-label': changed ? t.result.compare : t.result.page })} style={{ '--split': split } as React.CSSProperties}>
    {changed && <div className="compare-side"><Side source={beforeSource} order={beforeOrder} marks={beforeMarks} steps={beforeSteps} watch={watch} title={t.result.before} width={width} height={tallest.height} side="start" onLayout={fit}/></div>}
    <div className="compare-side compare-after"><Side source={afterSource} order={afterOrder} marks={afterMarks} steps={afterSteps} watch={watch} title={changed ? t.result.after : t.result.page} width={width} height={tallest.height} side="end" onLayout={place}/></div>
    {changed && <><span className="compare-name compare-name-before" aria-hidden="true">{t.result.before}</span>
    <span className="compare-name compare-name-after" aria-hidden="true">{t.result.after}</span>
    <input type="range" className="compare-range" min={0} max={100} step={5} value={split} aria-label={t.result.divider} aria-valuetext={t.result.dividerValue(split)}
      onChange={(event) => { setMoved(true); setSplit(Number(event.target.value)) }}/>
    <div className="compare-line" aria-hidden="true"><span style={handleAt === undefined ? undefined : { top: handleAt }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 7-5 5 5 5M16 7l5 5-5 5"/></svg></span></div></>}
    <p className="visually-hidden">{changed ? t.result.beforeLabel(beforeOrder.length, started.length) + ' ' + t.result.afterLabel(afterOrder.length, outcome.remaining.length) : t.run.pageLabel(afterOrder.length, outcome.remaining.length)}</p>
  </div>
}

function TryIt({ session, outcome, back }: { session: RunSession; outcome: Outcome; back: () => void }) {
  const t = useText()
  const preview = useRef<PagePreviewHandle>(null)
  const exit = useRef<HTMLButtonElement>(null)
  const small = useMedia('(max-width: 719px)')
  /** What the page does with the first Escape at this place. */
  const [escape, setEscape] = useState<'field' | 'window'>()
  const [visited, setVisited] = useState<string[]>([])
  const [file, setFile] = useState('')
  const source = useMemo(() => ({ html: outcome.html, mode: session.source.mode }), [outcome.html, session.source.mode])
  const upload = outcome.events.some((event) => event.type === 'explorer.completed' && event.data.barriers.some((barrier) => barrier.kind === 'click-only-upload'))
  return <div className="try">
    <PagePreview source={source} title={t.result.tryIt} zoom={small ? 0.92 : 1.1} interactive handle={preview}
      onMessage={(message) => {
        if (message.type === 'focus' && message.selector) {
          setEscape(message.escape)
          setVisited((now) => now.includes(message.selector!) ? now : [...now, message.selector!])
        } else if (message.type === 'file') setFile(message.name)
        else if (message.type === 'leave') exit.current?.focus()
      }}
      overlay={(layout, size) => <FocusPath {...size} moving marks={[]} stops={layout.order.filter((stop) => visited.includes(stop.selector))}/>}/>
    <div className="try-keys">
      <Keyboard lit={new Set()} small t={t} onPress={(key) => preview.current?.press(key)}/>
      <p role="status">{escape === 'field' ? t.result.tryHintField : file ? <strong>{t.result.arrived(file)}</strong> : upload ? t.result.tryHint : t.result.tryHintOther}</p>
      <button type="button" ref={exit} className="button" onClick={back}>{outcome.diff === '' ? t.result.back : t.result.compare}<small>{escape ? t.result.leaveTwice : t.result.leave}</small></button>
    </div>
  </div>
}

/** Words on a control that the first inspection could not see, such as an item inside a closed menu. */
function wordsOf(page: Document, selector: string): string | undefined {
  let element: Element | null = null
  try { element = page.querySelector(selector) } catch { /* Not a selector this copy understands. */ }
  const text = element?.getAttribute('aria-label') || element?.querySelector('h1,h2,h3,legend')?.textContent || element?.textContent || element?.getAttribute('placeholder')
  const words = text?.replace(/\s+/g, ' ').trim()
  return words && words.length > 48 ? words.slice(0, 47) + '…' : words
}

/** The same task before and after, one step per row. Taken from the recorded task results. */
function TaskTwice({ outcome, lang }: { outcome: Outcome; lang?: string }) {
  const t = useText()
  const [task] = outcome.tasks
  const before = outcome.before.find((entry) => entry.taskId === task?.id)
  const after = outcome.after.find((entry) => entry.taskId === task?.id)
  if (outcome.tasks.length !== 1 || !task || !before || !after) return null
  const names = new Map([...outcome.beforeInspection.controls, ...outcome.afterInspection.controls].map((control) => [control.selector, control.label]))
  // This copy never runs scripts or loads anything.
  const page = new DOMParser().parseFromString(outcome.html, 'text/html')
  /** The page's own words, in the page's language. Our stand-in for a missing name is in the visitor's. */
  const words = ({ action, value, selector }: Step) => {
    const own = ['type', 'upload', 'select'].includes(action) ? value : names.get(selector) || wordsOf(page, selector)
    return own ? <span lang={lang}>{own}</span> : <span>{labelText(t, drawnLater)}</span>
  }
  // Steps after the first failure were never reached, on either side.
  const [stopped, stoppedAfter] = [before, after].map((result) => result.steps.findIndex((step) => !step.pass))
  const effort = after.pass ? outcome.effort?.find((entry) => entry.taskId === task.id) : undefined
  const state = (pass: boolean, reachedYet: boolean) => !reachedYet ? 'none' : pass ? 'ok' : 'fail'
  return <section className="group twice"><h2>{t.result.twiceTitle}</h2>
    <table><thead><tr><th scope="col">{t.result.twiceStep}</th><th scope="col">{t.result.before}</th><th scope="col">{t.result.after}</th></tr></thead>
      <tbody>{task.steps.map((step, index) => <tr key={index}>
        <th scope="row">{t.result.stepNames[step.action]}{words(step)}</th>
        {[state(before.steps[index].pass, stopped < 0 || index <= stopped), state(after.steps[index].pass, stoppedAfter < 0 || index <= stoppedAfter)].map((result, column) => <td key={column} className={'twice-' + result}>
          {result === 'ok' ? <Check aria-hidden="true"/> : result === 'fail' ? <X aria-hidden="true"/> : <span aria-hidden="true">·</span>}
          <span className="visually-hidden">{result === 'ok' ? t.result.passedCheck : result === 'fail' ? t.result.failedCheck : t.result.notReached}</span></td>)}
      </tr>)}</tbody>
      {effort && <tfoot><tr><th scope="row">{t.result.twiceKeys}</th><td>{before.pass ? t.number(effort.before.keys) : t.results.never}</td><td>{t.number(effort.after.keys)}</td></tr></tfoot>}</table></section>
}

/** Reads the pictures from the visitor's page without running or loading anything. */
function picturesFrom(html: string, selectors: string[]): Map<string, string> {
  const page = new DOMParser().parseFromString(html, 'text/html')
  return new Map(selectors.flatMap((selector) => {
    try {
      const source = page.querySelector(selector)?.getAttribute('src') ?? ''
      return /^data:image\/(?:png|gif|jpeg|webp|avif|svg\+xml)[;,]/i.test(source) ? [[selector, source] as const] : []
    } catch { return [] }
  }))
}

const shownPictures = 3

/** One form for every picture, so a page with many of them is checked again only once. */
function Words({ session, outcome, barriers, show }: { session: RunSession; outcome: Outcome; barriers: Barrier[]; show: (selector: string) => void }) {
  const t = useText()
  // Words from a check that ended early are filled in again.
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(session.edits.map(({ selector, text }) => [selector, text])))
  const [error, setError] = useState('')
  const first = useRef<HTMLInputElement>(null)
  const busy = session.status === 'running'
  const unchecked = !busy && barriers.some((barrier) => session.edits.some((edit) => edit.selector === barrier.selector))
  const pictures = useMemo(() => picturesFrom(outcome.html, barriers.map((barrier) => barrier.selector)), [outcome.html, barriers])
  async function save(event: FormEvent) {
    event.preventDefault()
    const edits = barriers.flatMap(({ selector, pattern }) => texts[selector]?.trim() ? [{ selector, text: texts[selector].trim(), ...(pattern && { pattern }) }] : [])
    if (!edits.length) { setError(t.result.wordsEmpty); first.current?.focus(); return }
    setError('')
    try {
      await addDescriptions(session, edits, lookupSite(session.id)?.tasks)
    } catch { setError(t.result.wordsMissing) }
  }
  const row = ({ selector }: Barrier, index: number) => {
    const picture = pictures.get(selector)
    const id = 'words-' + index
    return <li key={selector}>
      {picture ? <img src={picture} alt=""/> : <span className="words-none"><BarrierPicture kind="missing-alt"/></span>}
      <div>
        <label htmlFor={id}>{t.result.wordsLabel}{barriers.length > 1 && <small>{t.result.wordsOf(index + 1, barriers.length)}</small>}</label>
        {!picture && <p className="hint">{t.result.wordsNoPicture}</p>}
        <input id={id} ref={index ? undefined : first} value={texts[selector] ?? ''} disabled={busy} maxLength={250} autoComplete="off"
          onChange={(event) => { setTexts({ ...texts, [selector]: event.target.value }); setError('') }}
          aria-invalid={error && !index ? true : undefined} aria-describedby={error && !index ? 'words-error' : undefined}/>
        <button type="button" className="button button-quiet" onClick={() => show(selector)}><Crosshair aria-hidden="true"/>{t.result.show}</button>
      </div>
    </li>
  }
  return <section className="group group-words"><h2>{t.result.wordsTitle}</h2><p>{t.result.wordsLine}</p>
    <form className="words" onSubmit={(event) => void save(event)} noValidate>
      <ul>{barriers.slice(0, shownPictures).map(row)}</ul>
      {barriers.length > shownPictures && <details className="fold"><summary>{t.result.wordsMore(barriers.length - shownPictures)}</summary>
        <ul>{barriers.slice(shownPictures).map((barrier, index) => row(barrier, index + shownPictures))}</ul></details>}
      {error ? <p className="error" id="words-error" role="alert">{error}</p> : unchecked && <p role="status">{t.result.wordsUnchecked}</p>}
      <button className="button" type="submit" disabled={busy}>{busy ? t.result.wordsSaving : t.result.wordsSave}</button>
    </form></section>
}

interface Entry {
  key: string; kind: BarrierKind; selector?: string
  /** On its own: a title, a line and sometimes the page's own error message or a note. */
  title: string; line: string; detail?: string; detailLang?: 'en'; note?: string; parts?: string[]
  /** Together with others: what they share, and the one name that tells this entry apart. */
  group: string; shared?: string; name: string
}
const crowd = 3

/** Long pages repeat the same problem many times. Repeats share one entry, and the places open underneath. */
function Entries({ entries, show, className = '' }: { entries: Entry[]; show?: (selector: string) => void; className?: string }) {
  const t = useText()
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) groups.set(entry.group, [...groups.get(entry.group) ?? [], entry])
  const find = ({ selector }: Entry) => show && selector && <button type="button" className="button button-quiet" onClick={() => show(selector)}><Crosshair aria-hidden="true"/>{t.result.show}</button>
  return <ul>{[...groups].flatMap(([title, group]) => group.length < crowd
    ? group.map((entry) => <li key={entry.key} className={'item ' + className}><BarrierPicture kind={entry.kind}/>
      <div><strong>{entry.title}</strong><p>{entry.line}</p>{entry.detail && <p className="hint" lang={entry.detailLang}>{entry.detail}</p>}
        {!!entry.parts?.length && <ul className="plain">{entry.parts.map((part) => <li key={part}>{part}</li>)}</ul>}{find(entry)}</div>
      {entry.note && <small>{entry.note}</small>}</li>)
    : [<li key={title} className="item"><BarrierPicture kind={group[0].kind}/>
      <div><strong>{title}</strong>{group[0].shared && <p>{group[0].shared}</p>}
        <details className="places"><summary>{t.result.places(group.length)}</summary><ul>{group.map((entry) => <li key={entry.key}><span>{entry.name}</span>{find(entry)}</li>)}</ul></details></div></li>])}</ul>
}

function TestLog({ session }: { session: RunSession }) {
  const t = useText()
  const cards = session.scenes.at(-1)?.cards ?? []
  return <ol className="tests">{cards.flatMap((card) => card.attempts.map((attempt, index) => <li key={card.id + index}>
    <header><BarrierPicture kind={card.kind}/><div><strong>{strategyText(t, attempt.strategy)}</strong>
      <span>{problemTitle(t, card)} · {t.run.repair(attempt.number)}</span></div>
      <Author attempt={attempt} t={t}/></header>
    {attempt.passed === false && <p className="returned">{reasonText(t, attempt.reason)}</p>}
    <ul>{attempt.checks?.map((check) => <li key={check.name} className={check.pass ? 'ok' : 'fail'}>
      {check.pass ? <Check aria-hidden="true"/> : <X aria-hidden="true"/>}<span>{t.result.logChecks[check.name] ?? check.name}</span>
      <b>{check.pass ? t.result.passedCheck : t.result.failedCheck}</b></li>)}</ul>
    {attempt.model?.usage && <p className="hint">{t.result.tokens(attempt.model.usage.inputTokens, attempt.model.usage.outputTokens)}</p>}
  </li>))}</ol>
}

function Downloads({ session, outcome, approve }: { session: RunSession; outcome: Outcome; approve: () => void }) {
  const t = useText()
  const own = session.id === ownPageId
  const { html, diff, folder } = useExport(session, outcome)
  const file = own ? session.title.slice(session.title.lastIndexOf('/') + 1).match(/^(.+)\.html?$/i)?.[1] ?? 'page' : session.id
  const asPatch = { name: t.result.download, Icon: Download, save: () => download('accessswarm-' + file + '.patch', diff) }
  // Whoever brings a page wants the page back. The patch is for the people who keep its code.
  const asPage = { name: t.result.downloadPage, Icon: FileDown, save: () => download(file + '-repaired.html', html, 'text/html') }
  return <>{(own ? [asPage, asPatch] : [asPatch, asPage]).map(({ name, Icon, save }, index) =>
    <button key={name} type="button" className={'button' + (index ? '' : ' button-primary button-large')} onClick={() => { if (!index) approve(); save() }}><Icon aria-hidden="true"/>{name}</button>)}
    {folder && <p className="hint">{t.result.backInFolder}</p>}</>
}

export default function Result({ id }: { id: string }) {
  const t = useText()
  const { session, missing, again } = useSession(id)
  const [trying, setTrying] = useState(false)
  const [shown, setShown] = useState<Place>()
  const stage = useRef<HTMLElement>(null)
  if (missing) return <NoPage own={id === ownPageId}/>
  if (session && (session.status === 'stopped' || session.status === 'failed')) return <RunProblem session={session} again={again}/>
  const outcome = session?.outcome
  if (!session || !outcome) return <p className="loading" role="status"><span className="loading-dots" aria-hidden="true"><i/><i/><i/></span>{t.result.loading}</p>
  const words = outcome.remaining.filter((barrier) => barrier.kind === 'missing-alt')
  const cards = session.scenes.at(-1)?.cards ?? []
  // A second look after new words ends sooner. What the first run already tried in vain stays listed as tried.
  const tried = new Set(cards.filter((card) => card.attempts.length).map((card) => card.id))
  const late = new Set(outcome.stopped?.unprocessed.filter((key) => !tried.has(key)))
  const notTried = outcome.remaining.filter((barrier) => barrier.kind !== 'missing-alt' && late.has(barrier.id))
  const left = outcome.remaining.filter((barrier) => barrier.kind !== 'missing-alt' && !late.has(barrier.id))
  const open = left.length + notTried.length
  // Whoever agreed to ask GPT also hears why it did not help.
  const remains = new Set(outcome.remaining.map((barrier) => barrier.id))
  const unhelped = cards.filter((card) => remains.has(card.id) && card.reason?.type === 'model-failed').map((card) => reasonText(t, card.reason))
  const notices = [...new Set(outcome.effort?.flatMap((entry) => entry.notice ?? []))]
  const remaining = new Set(outcome.remaining.map((barrier) => barrier.id))
  const fixed = cards.filter((card) => !remaining.has(card.id))
  const changed = outcome.diff !== ''
  const passed = outcome.after.filter((task) => task.pass).length
  const { people: judged, untried } = sortChecks(t, outcome.manualChecks)
  const people = judged.length
  // The engine's own verdict has the last word, whatever the lists below contain.
  const verdict: string = outcome.verificationStatus
  const untested = verdict === 'not-verified'
  const own = id === ownPageId
  const unfinished = !!outcome.stopped || untried.length > 0
  const tested = outcome.tasks.length
  const described = fixed.filter((card) => card.words).length
  const title = untested ? t.result.titleUntested : unfinished ? t.result.titleUnfinished(open) : open ? t.result.titleLeft(open) : people ? t.result.titlePeople(people + words.length) : words.length ? t.result.titleWords(words.length)
    : verdict === 'failed' || passed < tested ? t.result.titleOpen : verdict !== 'passed' ? t.result.titleUnsure
      : !tested ? described && described === fixed.length ? t.lines.words(described) : t.result.titleScan(fixed.length) : own ? t.result.titleOwn : changed ? t.result.titlePassed : t.result.titleClean
  const clear = !open && !people && !words.length && verdict === 'passed' && passed === tested
  const show = (selector: string) => {
    setTrying(false)
    setShown({ selector })
    stage.current?.scrollIntoView({ block: 'start', behavior: 'auto' })
    stage.current?.focus({ preventScroll: true })
  }
  const barrierEntry = (barrier: Barrier): Entry => {
    const name = labelText(t, barrier.description ?? (barrier.dynamic ? drawnLater : barrier.selector))
    const title = problemTitle(t, barrier)
    return { key: barrier.id, kind: barrier.kind, selector: barrier.selector, title, line: name, group: title, name }
  }
  const personEntry = ({ check, parts }: { check: ManualCheck; parts: string[] }, index: number): Entry => {
    const { title, line, detail, fromPage } = personText(t, check)
    return { key: 'check-' + index, kind: 'axe', selector: check.selector, title, line, detail, ...(check.code === 'script-error' && { detailLang: 'en' as const }), parts, ...(fromPage ? { group: line, name: title } : { group: title, shared: line, name: detail ?? check.selector ?? check.description }) }
  }
  const fixedEntry = (card: Card): Entry => {
    const title = problemTitle(t, card)
    const line = card.words ? t.result.described(card.words) : card.attempts.length ? strategyText(t, card.attempts.findLast((attempt) => attempt.passed)?.strategy ?? '') : t.lines.solved
    return { key: card.id, kind: card.kind, title, line, group: title, name: card.words ? line : labelText(t, card.label), ...(card.attempts.length && { note: t.result.tries(card.attempts.length) }) }
  }
  const lang = own ? undefined : 'en'
  const approve = () => { if (clear && !session.approved) { updateRun(id, { approved: true }); saveRun(id) } }
  return <div className="result">
    <header className="result-head">
      <p className="result-site" lang={lang}>{session.title}</p>
      <ScreenTitle page={session.title}>{title}</ScreenTitle>
      <p className="lead">{untested ? t.result.lineUntested : unfinished && !tested ? t.result.lineUnfinished : t.result.lineFixed(fixed.length, passed, tested)}</p>
    </header>
    <section className="result-stage" ref={stage} tabIndex={-1} aria-label={trying ? t.result.tryIt : changed ? t.result.compare : t.result.page}>
      <PageWindow title={<span lang={lang}>{session.title}</span>} tone={clear ? 'ok' : 'plain'}>
        {trying ? <TryIt session={session} outcome={outcome} back={() => setTrying(false)}/> : <Compare session={session} outcome={outcome} place={shown}/>}
      </PageWindow>
      {!trying && <div className="stage-note"><span>{changed && t.result.dividerHint}</span>
        <button type="button" className="button" onClick={() => setTrying(true)}>{t.result.tryIt}</button></div>}
    </section>
    <aside className="result-side">
      <div className="result-actions">
        {session.approved && clear && <p className="approved"><BadgeCheck aria-hidden="true"/>{t.result.approved}</p>}
        {changed ? <Downloads session={session} outcome={outcome} approve={approve}/> : <p>{t.result.noChange}</p>}
        {session.unsaved && <p className="effort-note"><TriangleAlert aria-hidden="true"/>{session.unsaved === 'result' ? t.result.unsavedResult : t.result.unsavedAll}</p>}
        <Link to={'/run/' + id} className="button button-quiet" onClick={() => updateRun(id, { index: 0, playing: true, skipping: false })}><Play aria-hidden="true"/>{t.result.watch}</Link>
      </div>
      {unfinished && <section className="group group-left"><h2>{t.result.notTriedTitle}</h2><p>{t.result.notTriedLine}</p>
        {untried.length > 0 && <ul className="plain">{untried.map((part) => <li key={part}>{part}</li>)}</ul>}
        <button type="button" className="button" onClick={again}><RotateCcw aria-hidden="true"/>{t.run.again}</button>
        {notTried.length > 0 && <Entries entries={notTried.map(barrierEntry)} show={show}/>}</section>}
      {own && !untested && tested > 0 && <p className="effort-note"><Hand aria-hidden="true"/>{t.result.unseen}</p>}
      <TaskTwice outcome={outcome} lang={lang}/>
      {notices.map((notice) => <p key={notice} className="effort-note"><Footprints aria-hidden="true"/>{t.result.effort[notice]}</p>)}
      {[...new Set(unhelped)].map((reason) => <p key={reason} className="effort-note"><Sparkles aria-hidden="true"/>{t.result.unhelped(reason, unhelped.filter((entry) => entry === reason).length)}</p>)}
      {words.length > 0 && <Words session={session} outcome={outcome} barriers={words} show={show}/>}
      {people > 0 && <section className="group group-people"><h2>{t.result.peopleTitle}</h2><p>{t.result.peopleLine}</p>
        <Entries entries={judged.map(personEntry)} show={show}/></section>}
      {left.length > 0 && <section className="group group-left"><h2>{t.result.leftTitle}</h2><p>{t.result.leftLine}</p>
        <Entries entries={left.map(barrierEntry)} show={show}/></section>}
      {fixed.length > 0 && <section className="group group-fixed"><h2>{t.result.fixedTitle}</h2><Entries entries={fixed.map(fixedEntry)} className="item-fixed"/></section>}
    </aside>
    <section className="result-more">
      {changed && <details className="fold"><summary>{t.result.codeTitle}</summary><CodeChange session={session} outcome={outcome}/></details>}
      {cards.some((card) => card.attempts.length) && <details className="fold"><summary>{t.result.logTitle}</summary><TestLog session={session}/></details>}
      {own && outcome.exclusions.length > 0 && <details className="fold"><summary>{t.result.excludedTitle}</summary><ul className="plain" lang="en">{outcome.exclusions.map((item) => <li key={item}>{item}</li>)}</ul></details>}
      <p className="hint">{t.result.limits}{session.elapsedMs ? t.space + t.result.elapsed(t.seconds(session.elapsedMs)) : ''}</p>
      <Link to={own ? '/your-page' : '/sites'} className="button">{t.result.another}</Link>
    </section>
  </div>
}

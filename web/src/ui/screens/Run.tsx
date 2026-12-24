import { useEffect, useState } from 'react'
import { ArrowRight, Flag, Pause, Play, RotateCcw, SkipForward, Square, Trash2 } from 'lucide-react'
import { useText } from '../../i18n'
import type { Outcome } from '../../engine/contracts'
import { lookupSite } from '../../sites'
import { LostPath } from '../art/Scenes'
import { useMedia } from '../hooks'
import { useModelStatus } from '../model/client'
import { PageWindow } from '../parts'
import { Link, ScreenTitle, useRouter } from '../router'
import { RunStage } from '../run/RunStage'
import { SwarmBoard } from '../run/SwarmBoard'
import { finishRun, forgetPage, getOwnPage, holdRun, ownPageId, restoreRun, saveRun, startRun, stopRun, updateRun, useRun } from '../run/store'
import { useExport } from '../run/own-files'
import type { RunSession, Speed } from '../run/store'
import { sceneText } from '../run/words'

export function requestFor(id: string) {
  if (id === ownPageId) {
    const page = getOwnPage()
    return page && { id, title: page.title, source: { html: page.html, mode: 'user' as const } }
  }
  const site = lookupSite(id)
  return site && { id, title: site.title, source: { html: site.html, mode: 'fixture' as const }, tasks: site.tasks }
}

export function NoPage({ own }: { own: boolean }) {
  const t = useText()
  return <section className="message">
    <LostPath className="message-art"/>
    <ScreenTitle page={own ? t.run.noPageTitle : t.run.unknownTitle}>{own ? t.run.noPageTitle : t.run.unknownTitle}</ScreenTitle>
    <p>{own ? t.run.noPageText : t.run.unknownText}</p>
    <Link to={own ? '/your-page' : '/sites'} className="button button-primary">{own ? t.run.addPage : t.run.other}</Link>
  </section>
}

export function RunProblem({ session, again }: { session: RunSession; again: () => void }) {
  const t = useText()
  const { go } = useRouter()
  const own = session.id === ownPageId
  const { halted, edits } = session
  const stopped = session.status === 'stopped'
  const title = stopped ? halted === 'left' ? t.run.leftTitle : halted === 'reloaded' ? t.run.reloadedTitle : t.run.stoppedTitle
    : session.failure === 'stalled' ? t.run.failedTitle : t.run.failedOther
  const line = stopped ? !own ? t.run.demoText : halted === 'reloaded' ? t.run.reloadedText : t.run.keptText
    : session.failure === 'stalled' ? t.run.failedText : t.run.failedOtherText
  return <section className="message">
    <LostPath className="message-art"/>
    <ScreenTitle page={title} first>{title}</ScreenTitle>
    <p>{line}{edits.length > 0 && t.space + t.run.keptWords(edits.length)}</p>
    <div className="actions"><button type="button" className="button button-primary" onClick={again}><RotateCcw aria-hidden="true"/>{t.run.again}</button>
      {own && <button type="button" className="button" onClick={() => { go('/your-page'); forgetPage() }}><Trash2 aria-hidden="true"/>{t.run.removePage}</button>}
      <Link to={own ? '/your-page' : '/sites'} className="button button-quiet">{t.run.other}</Link></div>
  </section>
}

/** Picks up the check of this page. A built-in page starts by itself, the visitor's own page only when they ask. */
export function useSession(id: string) {
  const { go } = useRouter()
  const session = useRun(id)
  const [missing, setMissing] = useState(false)
  const [restarted, setRestarted] = useState(false)
  const again = () => {
    const request = requestFor(id)
    if (!request) { setMissing(true); return }
    setRestarted(true)
    void startRun(request)
    // The check is shown while it runs, not only its result.
    go('/run/' + id)
  }
  useEffect(() => {
    if (restoreRun(id)) return
    const request = requestFor(id)
    if (!request) setMissing(true)
    else if (id === ownPageId) holdRun(request)
    else void startRun(request)
  }, [id])
  return { session, missing, again, restarted }
}

function usePlayback(session: RunSession | undefined) {
  const [settled, setSettled] = useState(-1)
  const index = session?.index ?? 0
  const count = session?.scenes.length ?? 0
  const scene = session?.scenes[index]
  const id = session?.id ?? ''
  const skipping = !!session?.skipping
  const wait = scene && session.playing ? scene.duration / session.speed : undefined
  useEffect(() => {
    if (wait === undefined) return
    const timer = setTimeout(() => {
      if (index < count - 1) updateRun(id, { index: skipping ? count - 1 : index + 1 })
      else setSettled(index)
    }, skipping || settled === index && index < count - 1 ? 0 : wait)
    return () => clearTimeout(timer)
  }, [id, index, count, wait, settled, skipping])
  return { scene, caughtUp: settled === index && index === count - 1 }
}

function Controls({ session, ended }: { session: RunSession; ended: boolean }) {
  const t = useText()
  const last = session.scenes.length - 1
  return <div className="controls">
    {ended
      ? <button type="button" className="round" aria-label={t.run.replay} title={t.run.replay} onClick={() => updateRun(session.id, { index: 0, playing: true, skipping: false })}><RotateCcw aria-hidden="true"/></button>
      : <button type="button" className="round" aria-label={session.playing ? t.run.pause : t.run.play} title={session.playing ? t.run.pause : t.run.play}
          onClick={() => updateRun(session.id, { playing: !session.playing, skipping: false })}>{session.playing ? <Pause aria-hidden="true"/> : <Play aria-hidden="true"/>}</button>}
    <input type="range" className="scrub" min={0} max={Math.max(1, last)} value={Math.min(session.index, last)} aria-label={t.run.progress}
      aria-valuetext={t.run.step(session.index + 1, last + 1)} style={{ backgroundSize: (last > 0 ? session.index / last * 100 : 0) + '% 6px' }}
      onChange={(event) => updateRun(session.id, { index: Number(event.target.value), playing: false, skipping: false })}/>
    <fieldset className="speeds"><legend className="visually-hidden">{t.run.speed}</legend>
      {([0.5, 1, 2] as Speed[]).map((speed) => <label key={speed}>
        <input type="radio" name="speed" checked={session.speed === speed} onChange={() => updateRun(session.id, { speed })}/><span>{t.run.speeds[speed]}</span>
      </label>)}
    </fieldset>
    <button type="button" className="button button-quiet skip-end" disabled={ended} aria-pressed={session.skipping && !ended} onClick={() => updateRun(session.id, { index: last, playing: true, skipping: true })}>
      <SkipForward aria-hidden="true"/><span>{t.run.skip}</span></button>
  </div>
}

function AskModel({ session }: { session: RunSession }) {
  const t = useText()
  const status = useModelStatus()
  const [agreed, setAgreed] = useState(false)
  const blocked = session.scenes.at(-1)?.cards.filter((card) => card.place === 'person').length ?? 0
  if (!status.enabled || !status.model || session.askedModel || !blocked) return null
  return <section className="ask">
    <h2>{t.run.askTitle(blocked)}</h2>
    <p>{t.run.askNote(status.model)}</p>
    <label className="check"><input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)}/><span>{t.run.askConsent}</span></label>
    <button type="button" className="button" disabled={!agreed} onClick={() => {
      const request = requestFor(session.id)
      if (request) void startRun({ ...request, model: true })
    }}>{t.run.ask}</button>
  </section>
}

/** Nothing left over and the engine agrees. Anything less gets no celebration and no approval. */
const passedClean = (outcome: Outcome) => outcome.verificationStatus === 'passed' && !outcome.remaining.length && !outcome.manualChecks.length

function Finish({ session, again }: { session: RunSession; again: () => void }) {
  const t = useText()
  const { go } = useRouter()
  const { outcome } = session
  if (!outcome) return null
  const changed = outcome.diff !== ''
  const passed = passedClean(outcome)
  const clean = !changed && passed
  return <div className="finish">
    {clean ? <><p className="finish-line">{outcome.tasks.length ? t.run.cleanTitle : t.result.titleScan(0)}</p><Link to="/sites" className="button button-primary button-large">{t.run.other}</Link></>
      : <button type="button" className="button button-primary button-large" onClick={() => {
          if (changed && passed) { updateRun(session.id, { approved: true }); saveRun(session.id) }
          go('/run/' + session.id + '/result')
        }}>{!passed ? t.run.seeOpen : changed && session.approved ? t.run.seeResult : t.run.approve}<ArrowRight aria-hidden="true"/></button>}
    {outcome.stopped && <button type="button" className="button" onClick={again}><RotateCcw aria-hidden="true"/>{t.run.again}</button>}
    {changed && <details className="fold"><summary>{t.run.code}</summary><CodeChange session={session} outcome={outcome}/></details>}
  </div>
}

/** The change as it applies to the visitor's own file. */
export function CodeChange({ session, outcome }: { session: RunSession; outcome: Outcome }) {
  return <DiffView diff={useExport(session, outcome).diff}/>
}

/** A picture written into a page is one line of many thousand letters. */
const readable = (line: string) => line.length > 600 ? line.slice(0, 400) + ' … ' + line.slice(-120) : line

function DiffView({ diff }: { diff: string }) {
  const lines = diff.split('\n').filter((line) => !/^(={3,}|---|\+\+\+)/.test(line))
  return <pre className="diff" tabIndex={0} lang="en"><code>{lines.map((line, index) =>
    <span key={index} className={line.startsWith('+') ? 'diff-add' : line.startsWith('-') ? 'diff-remove' : line.startsWith('@') ? 'diff-place' : undefined}>{readable(line) + '\n'}</span>)}</code></pre>
}

export default function Run({ id }: { id: string }) {
  const t = useText()
  const { session, missing, again, restarted } = useSession(id)
  const { scene, caughtUp } = usePlayback(session)
  const phone = useMedia('(max-width: 719px)')
  const own = id === ownPageId

  useEffect(() => {
    if (!own) return
    const stop = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) stopRun(id) }
    window.addEventListener('keydown', stop)
    return () => window.removeEventListener('keydown', stop)
  }, [id, own])

  if (missing) return <NoPage own={own}/>
  if (session && (session.status === 'stopped' || session.status === 'failed')) return <RunProblem session={session} again={again}/>
  const running = session?.status === 'running'
  const ended = !!session && !running && session.scenes.length > 0 && session.index === session.scenes.length - 1
  // Before the first scan is done there is no result to show.
  const scanned = !!session?.log.some((entry) => entry.type === 'probe' && entry.probe.call === 'inspect')
  const live = running && (caughtUp || !scene) ? session.live : undefined
  const cheer = !!session?.outcome && passedClean(session.outcome)
  const title = session?.title ?? requestFor(id)?.title ?? t.loading
  return <div className="run">
    <header className="run-head">
      <ScreenTitle page={title} first={restarted}><span lang={own ? undefined : 'en'}>{title}</span></ScreenTitle>
      {running && own && <div className="actions">
        {!session.rechecking && session.scenes.length > 0 && <button type="button" className="button" disabled={session.hurried || !scanned} onClick={() => finishRun(id)}><Flag aria-hidden="true"/>{t.run.enough}</button>}
        <button type="button" className="button button-quiet" onClick={() => stopRun(id)}><Square aria-hidden="true"/>{t.run.cancel}<small>{t.run.cancelHint}</small></button></div>}
    </header>
    <section className="run-stage" aria-label={t.run.page}>
      <PageWindow title={<span lang={own ? undefined : 'en'}>{title}</span>} tone={scene?.kind === 'verdict' ? scene.pass ? 'ok' : 'fail' : scene?.kind === 'finish' && cheer ? 'ok' : 'plain'}>
        {scene && session ? <>
          <p className="visually-hidden">{t.run.pageLabel(scene.lit, scene.cards.filter((card) => card.place !== 'done').length)}</p>
          <RunStage scene={scene} mode={session.source.mode} zoom={phone ? 0.92 : 1.1}/>
        </> : <div className="page-scroller page-waiting" aria-hidden="true"/>}
      </PageWindow>
      {session && session.scenes.length > 0 && <Controls session={session} ended={ended}/>}
    </section>
    <section className="run-swarm" aria-label={t.run.kicker}>
      <SwarmBoard scene={scene} live={live} running={running} lang={own ? undefined : 'en'} checks={session?.outcome?.manualChecks} cheer={cheer} untested={session?.outcome?.verificationStatus === 'not-verified'} left={session?.halted === 'left'}>{ended && <Finish session={session} again={again}/>}</SwarmBoard>
      {ended && <AskModel session={session}/>}
      {session && session.scenes.length > 3 && <details className="fold"><summary>{t.run.log}</summary>
        <div className="log" tabIndex={0} role="group" aria-label={t.run.log}><ol>{session.scenes.slice(0, session.index + 1).filter((entry) => entry.kind !== 'stop').map((entry, index) => <li key={index}>
          {entry.agent && <b>{t.agents[entry.agent].name}</b>}<span>{sceneText(t, entry)}</span>
        </li>)}</ol></div></details>}
    </section>
  </div>
}

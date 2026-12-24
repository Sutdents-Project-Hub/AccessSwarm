import type { CSSProperties, ReactNode } from 'react'
import { Check, CornerUpLeft, Hand, Sparkles } from 'lucide-react'
import { useText } from '../../i18n'
import type { Dictionary } from '../../i18n'
import { AgentFigure } from '../art/Agents'
import type { AgentMood } from '../art/Agents'
import { BarrierPicture } from '../art/Barriers'
import type { ManualCheck } from '../../engine/contracts'
import type { AgentName, Attempt, Card, LiveCheck, Scene } from './types'
import { labelText, liveText, personText, problemTitle, reasonText, sceneText, sortChecks, strategyText } from './words'

const agents: AgentName[] = ['explorer', 'developer', 'reviewer']

function mood(agent: AgentName, active: AgentName | undefined, scene: Scene | undefined, cheer: boolean): AgentMood {
  if (scene?.kind === 'finish') return cheer ? 'happy' : 'idle'
  if (agent !== active) return 'idle'
  if (scene?.kind === 'verdict') return scene.pass ? 'happy' : 'unhappy'
  return scene?.kind === 'accept' ? 'happy' : 'busy'
}

export function Author({ attempt, t }: { attempt: Attempt; t: Dictionary }) {
  return attempt.author === 'model'
    ? <span className="author author-model"><Sparkles aria-hidden="true"/>{t.run.gpt(attempt.model?.model ?? 'GPT', attempt.model?.call)}</span>
    : <span className="author">{t.run.builtIn}</span>
}

function TravelCard({ card, scene, t, lang }: { card: Card; scene: Scene; t: Dictionary; lang?: string }) {
  const at = card.place === 'developer' ? 1 : card.place === 'waiting' ? 0 : 2
  const returned = scene.kind === 'return'
  const stamp = scene.kind === 'verdict' && scene.active === card.id ? (scene.pass ? 'pass' : 'fail') : card.place === 'done' ? 'pass' : card.place === 'person' ? 'person' : returned ? 'fail' : undefined
  const latest = card.attempts.at(-1)
  return <div className={'travel' + (returned ? ' travel-back' : '')} style={{ '--at': at } as CSSProperties}>
    <article className={'card card-active' + (stamp ? ' card-' + stamp : '')}>
      <BarrierPicture kind={card.kind}/>
      <div>
        <h2>{problemTitle(t, card)}</h2>
        <p className="card-label" lang={lang}>{labelText(t, card.label)}</p>
        {latest && <p className="card-meta"><Author attempt={latest} t={t}/><span>{t.run.repair(latest.number)}</span></p>}
      </div>
      {stamp && <span className="stamp" aria-hidden="true">{stamp === 'pass' ? <Check/> : stamp === 'fail' ? <CornerUpLeft/> : <Hand/>}</span>}
    </article>
  </div>
}

const shownCards = 6

function Tray({ title, cards, checks = [], parts = [], tone, t, lang }: {
  title: string; cards: Card[]; checks?: readonly ManualCheck[]; tone: string; t: Dictionary; lang?: string
  /** What the check never got to, already counted. */
  parts?: readonly string[]
}) {
  const total = cards.length + checks.length
  const more = cards.length > shownCards ? cards.length - shownCards : 0
  return <section className={'tray tray-' + tone + (total + parts.length ? '' : ' tray-empty')}>
    <h2>{title}{(total > 0 || !parts.length) && <b>{t.number(total)}</b>}</h2>
    {total + parts.length > 0 && <ul>{cards.slice(0, shownCards).map((card) => <li key={card.id}>
      <BarrierPicture kind={card.kind}/>
      <span><b>{problemTitle(t, card)}</b>{card.words ? <span>{t.result.described(card.words)}</span> : <span lang={lang}>{labelText(t, card.label)}</span>}</span>
      {(card.late || card.retried) && <em>{card.late ? t.run.late : t.run.retried}</em>}
    </li>)}
      {checks.map((check, index) => {
        const { title, fromPage } = personText(t, check)
        return <li key={'check ' + index}><BarrierPicture kind="axe"/><span><b>{t.run.unsure}</b><span lang={fromPage ? lang : undefined}>{title}</span></span></li>
      })}
      {more > 0 && <li className="tray-more">{t.run.andMore(more)}</li>}
      {parts.map((part) => <li key={part}><BarrierPicture kind="axe"/><span><b>{part}</b></span></li>)}</ul>}
  </section>
}

export function SwarmBoard({ scene, live, running, lang, checks = [], cheer = false, untested = false, left = false, children }: {
  scene: Scene | undefined; live?: LiveCheck; running: boolean; children?: ReactNode
  /** Controls the finished check could not judge. */
  checks?: readonly ManualCheck[]
  /** The finished check left nothing open. */
  cheer?: boolean
  /** The page ran scripts, yet gave the engine nothing to try. */
  untested?: boolean
  /** The check ended because the visitor went to another screen. */
  left?: boolean
  /** Language of the tested page's own words, when it is known. */
  lang?: string
}) {
  const t = useText()
  const active = scene?.cards.find((card) => card.id === scene.active)
  const reviewing = active?.place === 'reviewer'
  const speaker: AgentName | undefined = live ? (scene?.cards.length ? (reviewing ? 'reviewer' : 'developer') : 'explorer') : scene?.agent ?? (scene ? undefined : 'explorer')
  const { people, untried } = sortChecks(t, checks)
  const open = scene?.kind === 'finish' && !cheer ? people.length + scene.cards.filter((card) => card.place === 'person').length : 0
  const late = scene?.kind === 'finish' && (untried.length > 0 || scene.cards.some((card) => card.place === 'waiting'))
  // Zero tasks after an early end says nothing about the page.
  const early = left ? t.run.leftTitle : t.lines.timeUp
  const text = live ? liveText(t, live, reviewing) : !scene ? t.live.loading : scene.kind === 'finish' && untested ? t.lines.untested
    : late && !scene.totals?.total ? early
    : sceneText(t, scene) + (late ? t.space + early : open ? t.space + t.lines.open(open) : '')
  const announced = scene && ['found', 'verdict', 'person', 'finish'].includes(scene.kind) ? text : ''
  const at = speaker ? agents.indexOf(speaker) : 1
  const rest = scene?.cards.filter((card) => card.id !== active?.id) ?? []
  const settled = scene?.kind === 'finish'
  const placed = settled ? scene.cards : rest
  return <div className="board">
    <div className={'speech speech-' + (speaker ?? 'all') + (scene?.kind === 'verdict' && !live ? scene.pass ? ' speech-ok' : ' speech-fail' : '')} style={{ '--at': at } as CSSProperties}>
      <p key={text}>{text}</p>
      {live && running && <span className="speech-now" aria-hidden="true"/>}
    </div>
    <p className="visually-hidden" role="status">{announced}</p>
    <ol className="lane">
      {agents.map((agent) => <li key={agent} className={speaker === agent ? 'lane-active' : undefined}>
        <AgentFigure agent={agent} mood={live && speaker === agent ? 'busy' : mood(agent, speaker, scene, cheer)}/>
        <strong>{t.agents[agent].name}</strong><span>{t.agents[agent].job}</span>
      </li>)}
    </ol>
    {!settled && <div className="desk" aria-hidden={active ? undefined : true}>
      <svg className="desk-track" viewBox="0 0 600 24" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M8 12H592"/></svg>
      {active && scene && <TravelCard key={active.id} card={active} scene={scene} t={t} lang={lang}/>}
    </div>}
    {settled && children}
    {active && !settled && active.attempts.length > 0 && <ol className="attempts">
      {active.attempts.map((attempt) => <li key={attempt.number + attempt.strategy} className={attempt.passed === undefined ? 'open' : attempt.passed ? 'ok' : 'fail'}>
        <span className="attempt-number">{t.number(attempt.number)}</span>
        <span>{strategyText(t, attempt.strategy)}{attempt.passed === false && <b>{reasonText(t, attempt.reason)}</b>}</span>
        <small>{t.run.lines(attempt.added, attempt.removed)}</small>
      </li>)}
    </ol>}
    <div className="trays">
      {(!settled || late) && <Tray title={settled ? t.run.notTried : t.run.waiting} tone="waiting" cards={placed.filter((card) => !['done', 'person'].includes(card.place))} parts={settled ? untried : undefined} t={t} lang={lang}/>}
      <Tray title={t.run.done} tone="done" cards={placed.filter((card) => card.place === 'done')} t={t} lang={lang}/>
      <Tray title={t.run.person} tone="person" cards={placed.filter((card) => card.place === 'person')} checks={settled ? people.map(({ check }) => check) : undefined} t={t} lang={lang}/>
    </div>
  </div>
}

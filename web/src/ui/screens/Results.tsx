import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { FileJson } from 'lucide-react'
import { useText } from '../../i18n'
import type { Dictionary } from '../../i18n'
import { LostPath } from '../art/Scenes'
import { ScreenTitle } from '../router'
import { charted, isModelMethod, loadResults, resultFiles } from '../results'
import type { MethodRow, PageGroup, PageState, Results as Loaded, VersionRun } from '../results'

const questions = ['finish', 'repair', 'harm'] as const
type Question = (typeof questions)[number]
const states: readonly PageState[] = ['already', 'finished', 'stuck', 'lost']

function Token({ state }: { state: PageState }) {
  return <svg className={'token token-' + state} viewBox="0 0 30 36" aria-hidden="true" focusable="false">
    <path className="token-page" d="M6 3h12l8 8v19a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z"/>
    {(state === 'already' || state === 'finished') && <path className="token-mark" d="m9 20 4.5 4.5L21 16"/>}
    {(state === 'stuck' || state === 'lost') && <path className="token-mark" d="m10 16 9 9m0-9-9 9"/>}
  </svg>
}

const nameOf = (t: Dictionary, method: string) =>
  t.results.methods[method] ?? (isModelMethod(method) ? t.results.methods.model : method.replaceAll('-', ' '))
const swarmIn = (run: VersionRun) => run.rows.find((row) => row.method === 'swarm') ?? run.rows.at(-1)
const total = (row: MethodRow) => row.finished + row.already

/** One page per place, in the same order in every row, so rows compare like bars. */
function FinishRow({ row, t }: { row: MethodRow; t: Dictionary }) {
  const pages = [...row.pages].sort((left, right) => states.indexOf(left.state) - states.indexOf(right.state))
  return <>
    <div className="tokens" role="img" style={{ '--across': pages.length > 16 ? 16 : pages.length } as CSSProperties}
      aria-label={t.results.rowLabel(nameOf(t, row.method), row.finished, row.blocked, row.already)}>
      {pages.map((page) => <span key={page.id} title={page.id + ' · ' + t.results.states[page.state]}><Token state={page.state}/></span>)}
    </div>
    <b className="score" aria-hidden="true">{t.results.score(total(row), row.pages.length)}</b>
  </>
}

function RepairRow({ row, t }: { row: MethodRow; t: Dictionary }) {
  const found = Math.max(0, row.found - row.fixed)
  const missed = Math.max(0, row.seeded - row.fixed - found)
  const parts = [['fixed', row.fixed, t.results.fixed], ['found', found, t.results.found], ['missed', missed, t.results.missed]] as const
  return <>
    <div className="units" role="img" aria-label={nameOf(t, row.method) + ': ' + parts.map(([, value, label]) => label + ' ' + t.number(value)).join(', ')}>
      {parts.flatMap(([kind, value]) => Array.from({ length: value }, (_, index) => <i key={kind + index} className={'unit unit-' + kind}/>))}
    </div>
    <b className="score" aria-hidden="true">{t.results.score(row.fixed, row.seeded)}</b>
  </>
}

const HarmRow = ({ row, t }: { row: MethodRow; t: Dictionary }) =>
  <p className="harm"><Token state={row.harm ? 'lost' : 'finished'}/><span>{row.harm ? t.results.harm(row.harm) : t.results.harmNone}</span></p>

function Legend({ question, t, lost }: { question: Question; t: Dictionary; lost: boolean }) {
  if (question === 'harm') return null
  return <ul className="legend">{question === 'finish'
    ? states.filter((state) => state !== 'lost' || lost).map((state) => <li key={state}><Token state={state}/>{t.results.states[state]}</li>)
    : (['fixed', 'found', 'missed'] as const).map((kind) => <li key={kind}><i className={'unit unit-' + kind}/>{t.results[kind]}</li>)}</ul>
}

const answer: Record<Question, (row: MethodRow, t: Dictionary) => string> = {
  finish: (row, t) => t.results.score(total(row), row.pages.length),
  repair: (row, t) => t.results.score(row.fixed, row.seeded),
  harm: (row, t) => t.number(row.harm),
}

function Numbers({ run, t, label }: { run: VersionRun; t: Dictionary; label: string }) {
  const c = t.results.column
  const swarm = swarmIn(run)
  // Swarm first, so a narrow card shows it without scrolling.
  const rows = [...run.rows].reverse()
  const keys = swarm?.pages.some((page) => page.keys)
  const pressed = (value: number | undefined) => value === undefined ? t.results.never : t.number(value)
  return <details className="fold"><summary>{t.results.table}</summary>
    <div className="table-scroll" tabIndex={0} role="region" aria-label={label + ', ' + t.results.table}>
      <table><thead><tr>{[c.method, c.already, c.finished, c.stuck, c.found, c.removed, c.fixed, c.tries, c.people, c.broke].map((name) => <th scope="col" key={name}>{name}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.method}><th scope="row">{nameOf(t, row.method)}</th>
          <td>{t.number(row.already)}</td><td>{t.number(row.finished)}</td><td>{t.number(row.pages.length - total(row))}</td>
          <td>{t.results.score(row.found, row.seeded)}</td><td>{t.results.score(row.removed, row.seeded)}</td>
          <td>{row.confirmed ? t.results.score(row.fixed, row.seeded) : t.results.notRun}</td>
          <td>{t.number(row.tries)}</td><td>{t.number(row.people)}</td><td>{t.number(row.harm)}</td></tr>)}</tbody></table>
      <table><thead><tr><th scope="col">{c.page}</th>{rows.map((row) => <th scope="col" key={row.method}>{nameOf(t, row.method)}</th>)}{keys && <th scope="col">{c.keys}</th>}</tr></thead>
        <tbody>{swarm?.pages.map((page) => <tr key={page.id}><th scope="row" lang="en">{page.id}</th>
          {rows.map((row) => {
            const state = row.pages.find((entry) => entry.id === page.id)?.state
            return <td key={row.method} className={state && 'cell-' + state}>{state && t.results.states[state]}</td>
          })}
          {keys && <td>{t.results.change(pressed(page.keys?.before), pressed(page.keys?.after))}</td>}</tr>)}</tbody></table>
    </div></details>
}

/** How earlier versions did on the same pages, whatever the answer. */
function Earlier({ group, question, t, label }: { group: PageGroup; question: Question; t: Dictionary; label: string }) {
  if (group.versions.length < 2) return null
  const methods = group.versions.at(-1)!.rows.map((row) => row.method).reverse()
  return <details className="fold"><summary>{t.results.earlier}</summary>
    <div className="table-scroll" tabIndex={0} role="region" aria-label={label + ', ' + t.results.earlier}>
      <table><thead><tr><th scope="col">{t.results.column.version}</th>{methods.map((method) => <th scope="col" key={method}>{nameOf(t, method)}</th>)}</tr></thead>
        <tbody>{group.versions.map((run) => <tr key={run.hash}><th scope="row">{t.results.version(run.version)}</th>
          {methods.map((method) => {
            const row = run.rows.find((entry) => entry.method === method)
            return <td key={method}>{row ? answer[question](row, t) : t.results.notRun}</td>
          })}</tr>)}</tbody></table>
    </div></details>
}

function titleOf(t: Dictionary, group: PageGroup, practice: number): string {
  const { sets } = t.results
  return group.set === 'heldout' ? sets.heldout(group.round) : group.set === 'development' ? sets.development(practice) : sets[group.set === 'others' ? 'others' : 'other'](group.set)
}

function Card({ run, group, title, question, tag, earlier }: { run: VersionRun; group: PageGroup; title: string; question: Question; tag?: { text: string; now: boolean }; earlier?: boolean }) {
  const t = useText()
  const swarm = swarmIn(run)
  const rival = run.rows.find((row) => row.method === 'single-pass-best')
  const label = title + ', ' + t.results.version(run.version)
  // A method that repairs nothing cannot break anything either.
  const rows = charted(run.rows).filter((row) => question !== 'harm' || row.tries > 0)
  return <section className={'version' + (tag ? tag.now ? ' version-now' : ' version-first' : '')} aria-label={label}>
    <header><h3>{title}</h3>{tag && <span className={'tag' + (tag.now ? '' : ' tag-seen')}>{tag.text}</span>}</header>
    <p className="version-note">{(t.results.setLine[group.set as keyof Dictionary['results']['setLine']] ?? t.results.setLine.other)(group.pages)}</p>
    <ul className="methods">{rows.map((row) => <li key={row.method} className={'method' + (row === swarm ? ' method-main' : '')}>
      <strong>{nameOf(t, row.method)}</strong>
      {question === 'finish' ? <FinishRow row={row} t={t}/> : question === 'repair' ? <RepairRow row={row} t={t}/> : <HarmRow row={row} t={t}/>}
    </li>)}</ul>
    {question === 'finish' && swarm && <p className="version-sum">{t.results.sum(swarm.finished, swarm.blocked)}{rival && t.space + t.results.rival(total(swarm) - total(rival))}</p>}
    {question === 'repair' && run.rows.some((row) => row.tries > 0 && !row.confirmed) && <p className="version-note">{t.results.scanOnly}</p>}
    <div className="version-more">
      {earlier && <Earlier group={group} question={question} t={t} label={label}/>}
      <Numbers run={run} t={t} label={label}/>
      <p className="hint">{[t.results.ran(t.date(run.started), run.chromium), run.runs > 1 && t.results.runs(run.runs, run.agreed)].filter(Boolean).join(t.space)}</p>
    </div>
  </section>
}

function readQuestion(): Question {
  const wanted = new URLSearchParams(location.search).get('show')
  return questions.find((question) => question === wanted) ?? 'finish'
}

export default function Results() {
  const t = useText()
  const [question, setQuestion] = useState<Question>(readQuestion)
  const [data, setData] = useState<Loaded>()
  const [failed, setFailed] = useState(false)
  const [round, setRound] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    loadResults(abort.signal).then(setData, () => { if (!abort.signal.aborted) setFailed(true) })
    return () => abort.abort()
  }, [round])
  const titles: Record<Question, [string, string]> = {
    finish: [t.results.title, t.results.line], repair: [t.results.repairTitle, t.results.repairLine], harm: [t.results.harmTitle, t.results.harmLine],
  }
  function choose(next: Question) {
    setQuestion(next)
    history.replaceState(null, '', next === 'finish' ? '/results' : '/results?show=' + next)
  }
  const practice = data?.groups.filter((group) => group.set === 'development') ?? []
  const seen = data?.groups.filter((group) => !group.versions.at(-1)!.independent) ?? []
  const lost = !!data?.groups.some((group) => group.versions.some((run) => run.rows.some((row) => row.pages.some(({ state }) => state === 'lost'))))
  const name = (group: PageGroup) => titleOf(t, group, practice.indexOf(group) + 1)
  return <div className="results">
    <header className="screen-head results-head">
      <div><ScreenTitle page={t.nav.results}>{titles[question][0]}</ScreenTitle><p className="lead">{titles[question][1]}</p></div>
    </header>
    <fieldset className="filters questions"><legend className="visually-hidden">{t.results.legend}</legend>
      {questions.map((name) => <label key={name}><input type="radio" name="question" checked={question === name} onChange={() => choose(name)}/><span>{titles[name][0]}</span></label>)}
    </fieldset>
    {failed ? <section className="message" role="alert"><LostPath className="message-art"/><h2>{t.results.errorTitle}</h2><p>{t.results.errorText}</p>
      <button type="button" className="button button-primary" onClick={() => { setFailed(false); setRound((value) => value + 1) }}>{t.results.retry}</button></section>
      : !data ? <p className="loading" role="status"><span className="loading-dots" aria-hidden="true"><i/><i/><i/></span>{t.results.loading}</p>
      : !data.groups.length ? <p className="loading">{t.results.none}</p>
      : <div className="sets">
        <Legend question={question} t={t} lost={lost}/>
        {data.meetings.length > 0 && <section className="set">
          <header><h2>{t.results.newTitle}</h2><p>{t.results.newLine}</p></header>
          <div className="versions versions-new">{data.meetings.map(({ group, run }) => <Card key={group.key + run.hash} run={run} group={group} title={name(group)} question={question}
            tag={{ now: run.version === data.current, text: run.version === data.current ? t.results.now : t.results.version(run.version) }}/>)}</div>
          <p className="hint">{t.results.authors}</p>
        </section>}
        {seen.length > 0 && <section className="set">
          <header><h2>{t.results.seenTitle}</h2><p>{t.results.seenLine}</p></header>
          <div className="versions">{seen.map((group) => <Card key={group.key} run={group.versions.at(-1)!} group={group} title={group.versions[0].independent ? t.results.sets.again(name(group)) : name(group)} question={question} earlier/>)}</div>
        </section>}
      </div>}
    <section className="data-files"><details className="fold"><summary>{t.results.data}</summary><p>{t.results.dataLine}</p>
      <ul>{resultFiles.map((file) => <li key={file.name}><a href={file.url} download={file.name}><FileJson aria-hidden="true"/><span lang="en">{file.name}</span></a></li>)}</ul></details>
      <p className="hint">{t.results.limits}</p></section>
  </div>
}

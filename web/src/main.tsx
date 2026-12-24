import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserPagePort, inputHtml, mountSandbox, runSwarm } from './engine'
import type { Event, Outcome, Source } from './engine'
import { developmentSites, lookupSite } from './sites'
import './style.css'

function Preview({ source, title, returnFocus }: {
  source: Source; title: string; returnFocus: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!host.current) return
    setError('')
    let active = true
    const frame = mountSandbox(host.current, source, {
      title, onEscape: returnFocus,
      onError: (cause) => { if (active) setError(cause.message) },
    })
    void frame.ready.catch((cause: unknown) => { if (active) setError(String(cause)) })
    return () => { active = false; frame.close() }
  }, [source, title, returnFocus])
  return <section><h2>{title}</h2>{error && <p role="alert">{error}</p>}<div className="preview" ref={host}/></section>
}

function eventText(event: Event) {
  switch (event.type) {
    case 'run.started': return 'Run started'
    case 'run.finished': return event.data.passedTasks + '/' + event.data.totalTasks + ' simulated tasks passed'
    case 'explorer.completed': return 'Found ' + event.data.barriers.length + ' barriers'
    case 'board.changed': return event.data.barrierId + ' · ' + event.data.state + (event.data.reason ? ' · ' + event.data.reason : '')
    case 'developer.proposed': return 'Attempt ' + event.data.attempt + ' · ' + event.data.strategy
    case 'developer.skipped': return event.data.reason
    case 'reviewer.decided': return event.data.pass ? 'Independent review passed' : event.data.reason
  }
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function App() {
  const [siteId, setSiteId] = useState(developmentSites[0].id)
  const [personal, setPersonal] = useState('')
  const [activity, setActivity] = useState<Event[]>([])
  const [result, setResult] = useState<{ source: Source; after: Source; outcome: Outcome; elapsed: number }>()
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const launch = useRef<HTMLButtonElement>(null)
  const releaseFocus = useRef(() => launch.current?.focus())
  const fixture = lookupSite(siteId)
  const initial = useRef<Source>({ html: developmentSites[0].html, mode: 'fixture' })
  const [preview, setPreview] = useState<Source>(initial.current)

  async function run() {
    if (!host.current || running) return
    setError('')
    setResult(undefined)
    setActivity([])
    const validated = inputHtml.safeParse(fixture?.html ?? personal)
    if (!validated.success) { setError('Enter HTML between 1 byte and 1 MiB.'); return }
    const source: Source = { html: validated.data, mode: fixture ? 'fixture' : 'user' }
    setPreview(source)
    setRunning(true)
    const started = performance.now()
    try {
      const outcome = await runSwarm(createBrowserPagePort(host.current), {
        source, tasks: fixture?.tasks, onEvent: (event) => setActivity((events) => [...events, event]),
      })
      setResult({ source, after: { ...source, html: outcome.html }, outcome, elapsed: performance.now() - started })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setRunning(false)
    }
  }

  async function loadFile(file: File | undefined) {
    if (!file) return
    setError('')
    if (file.size === 0 || file.size > 1024 * 1024) {
      setError('Choose an HTML file between 1 byte and 1 MiB.')
      return
    }
    try {
      setPersonal(await file.text())
    } catch {
      setError('The selected file could not be read.')
    }
  }

  return <>
    <a className="skip" href="#engine">Skip to engine</a>
    <main id="engine" className="mx-auto max-w-7xl p-5">
      <h1>AccessSwarm engine</h1>
      <form onSubmit={(event) => { event.preventDefault(); void run() }}>
        <label htmlFor="site">Page to check</label>
        <select id="site" value={siteId} disabled={running} onChange={(event) => {
          const id = event.currentTarget.value
          setSiteId(id)
          setResult(undefined)
          setActivity([])
          setError('')
          const choice = lookupSite(id)
          if (choice) setPreview({ html: choice.html, mode: 'fixture' })
        }}>
          {developmentSites.map((site) => <option key={site.id} value={site.id}>{site.title}</option>)}
          <option value="custom">Your HTML</option>
        </select>
        {!fixture && <>
          <label htmlFor="source">Paste HTML</label>
          <textarea id="source" rows={6} value={personal} disabled={running} onChange={(event) => setPersonal(event.target.value)}/>
          <label htmlFor="file">Or select an HTML file</label>
          <input id="file" type="file" accept=".html,.htm,text/html" disabled={running}
            onChange={(event) => void loadFile(event.target.files?.[0])}/>
          <p>Imported previews run inline scripts in an isolated frame. Remote assets and submissions are blocked. Downloads preserve your original page code with the proposed edits.</p>
        </>}
        <button ref={launch} aria-disabled={running} type="submit">{running ? 'Checking…' : 'Run engine'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <p role="status">{running ? 'Browser checks in progress.' : result
        ? 'Run finished in ' + (result.elapsed / 1000).toFixed(2) + ' seconds.' : ''}</p>
      {(fixture || result || running) && <>
        <p>Press Escape inside a preview to return to the engine.</p>
        <div className="previews">
          <Preview source={result?.source ?? preview} title="Original page" returnFocus={releaseFocus.current}/>
          {result && <Preview source={result.after} title="Repaired page" returnFocus={releaseFocus.current}/>}
        </div>
      </>}
      {result && <section>
        <h2>Repair results</h2>
        <p>{result.outcome.after.filter((task) => task.pass).length} of {result.outcome.tasks.length} simulated tasks passed.
          {result.outcome.tasks.length === 0 && ' No keyboard tasks with observable effects were found.'}</p>
        {!!result.outcome.beforeInspection.noEffect?.length && <p>
          No observed click effect on {result.outcome.beforeInspection.noEffect.length} {result.outcome.beforeInspection.noEffect.length === 1 ? 'control' : 'controls'}.
        </p>}
        {result.outcome.exclusions.length > 0 && !fixture && <ul>{result.outcome.exclusions.map((item) => <li key={item}>{item}</li>)}</ul>}
        <button type="button" onClick={() => download('accessswarm-repaired.html', result.outcome.html)}>Download HTML</button>
        {' '}<button type="button" disabled={!result.outcome.diff} onClick={() => download('accessswarm.patch', result.outcome.diff)}>Download diff</button>
        {result.outcome.diff && <details><summary>Unified diff</summary><pre>{result.outcome.diff}</pre></details>}
      </section>}
      {!!activity.length && <details open>
        <summary>Agent events</summary>
        <ol>{activity.map((event) => <li key={event.seq}>{event.agent} · {eventText(event)}</li>)}</ol>
      </details>}
      <div ref={host}/>
    </main>
  </>
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root.')
createRoot(root).render(<App/>)

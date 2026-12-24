import { Component, Suspense, lazy, useEffect } from 'react'
import type { ReactNode } from 'react'
import { ChartColumn, FileCode, Keyboard as KeyboardIcon, Languages, LayoutGrid } from 'lucide-react'
import { LanguageProvider, useLanguage, useText } from '../i18n'
import { BrandMark, LostPath } from './art/Scenes'
import { useMedia } from './hooks'
import { Link, RouterProvider, ScreenTitle, useRouter } from './router'
import { leaveRun } from './run/store'
import { Home } from './screens/Home'

const Sites = lazy(() => import('./screens/Sites'))
const Run = lazy(() => import('./screens/Run'))
const Result = lazy(() => import('./screens/Result'))
const OwnPage = lazy(() => import('./screens/OwnPage'))
const Results = lazy(() => import('./screens/Results'))

const runPath = /^\/run\/([a-z0-9-]+)(\/result)?\/?$/

function Screen() {
  const { path } = useRouter()
  if (path === '/') return <Home/>
  if (path === '/sites') return <Sites/>
  if (path === '/your-page') return <OwnPage/>
  if (path === '/results') return <Results/>
  const run = runPath.exec(path)
  if (run) return run[2] ? <Result key={run[1]} id={run[1]}/> : <Run key={run[1]} id={run[1]}/>
  return <Missing/>
}

function Missing() {
  const t = useText()
  return <section className="message">
    <LostPath className="message-art"/>
    <ScreenTitle page={t.missing.title}>{t.missing.title}</ScreenTitle>
    <p>{t.missing.line}</p>
    <Link to="/" className="button button-primary">{t.missing.action}</Link>
  </section>
}

function Loading() {
  const t = useText()
  return <p className="loading" role="status"><span className="loading-dots" aria-hidden="true"><i/><i/><i/></span>{t.loading}</p>
}

class Boundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

function Crash() {
  const t = useText()
  return <section className="message" role="alert">
    <LostPath className="message-art"/>
    <h1>{t.crash.title}</h1><p>{t.crash.line}</p>
    <button type="button" className="button button-primary" onClick={() => location.reload()}>{t.crash.action}</button>
  </section>
}

function DemoNote() {
  const t = useText()
  return <details className="demo-note" name="demo-note" onKeyDown={(event) => {
    if (event.key !== 'Escape') return
    event.currentTarget.open = false
    event.currentTarget.querySelector('summary')?.focus()
  }}>
    <summary><i aria-hidden="true"/>{t.simulated.label}</summary>
    <div><strong>{t.simulated.title}</strong><p>{t.simulated.text}</p></div>
  </details>
}

function Shell() {
  const { t, toggle, language } = useLanguage()
  const { path } = useRouter()
  const watching = runPath.exec(path)?.[1]
  // Going from the check to its result is no goodbye. Any other screen is.
  useEffect(() => watching ? () => leaveRun(watching) : undefined, [watching])
  const items = [
    { to: '/', label: t.nav.try, icon: KeyboardIcon, active: path === '/' },
    { to: '/sites', label: t.nav.sites, icon: LayoutGrid, active: path === '/sites' || (path.startsWith('/run/') && !path.startsWith('/run/your-page')) },
    { to: '/your-page', label: t.nav.own, icon: FileCode, active: path === '/your-page' || path.startsWith('/run/your-page') },
    { to: '/results', label: t.nav.results, icon: ChartColumn, active: path === '/results' },
  ]
  // The navigation sits between the brand and the tools on a rail, and after them on a phone, so Tab follows what is seen.
  const rail = useMedia('(min-width: 720px) and (min-height: 600px)')
  const navigation = <nav className="shell-nav" aria-label={t.nav.label}>
    <ul>{items.map(({ to, label, icon: Icon, active }) => <li key={to}>
      <Link to={to} className={active ? 'active' : undefined} aria-current={active ? 'page' : undefined}><Icon aria-hidden="true"/><span>{label}</span></Link>
    </li>)}</ul>
  </nav>
  return <>
    <a className="skip-link" href="#content" onClick={(event) => {
      event.preventDefault()
      document.getElementById('content')?.focus()
    }}>{t.nav.skip}</a>
    <header className={'shell' + (rail ? ' shell-rail' : '')}>
      <Link to="/" className="brand" aria-label={t.nav.home}><BrandMark/><span>AccessSwarm</span></Link>
      {rail && navigation}
      <div className="shell-tools">
        <DemoNote/>
        <button type="button" className="language" onClick={toggle}>
          <Languages aria-hidden="true"/><span lang={language === 'en' ? 'zh-Hant' : 'en'}>{t.nav.language}</span><span className="visually-hidden">{t.nav.languageLabel}</span>
        </button>
      </div>
      {!rail && navigation}
    </header>
    <main id="content" tabIndex={-1}>
      <Boundary key={path} fallback={<Crash/>}><Suspense fallback={<Loading/>}><Screen/></Suspense></Boundary>
    </main>
  </>
}

export function App() {
  return <LanguageProvider><RouterProvider><Shell/></RouterProvider></LanguageProvider>
}

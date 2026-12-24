import { useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import type { Site } from '../../engine/contracts'
import { useText } from '../../i18n'
import { developmentSites } from '../../sites'
import { BarrierPicture } from '../art/Barriers'
import { useNearby } from '../hooks'
import { FocusPath } from '../preview/FocusPath'
import { PagePreview } from '../preview/PagePreview'
import { Link, ScreenTitle } from '../router'
import { isKeyboardKind } from '../run/director'
import { clearUnfinished } from '../run/store'
import { groups, groupsFor } from '../sitesInfo'
import type { Group } from '../sitesInfo'

function Thumbnail({ site }: { site: Site }) {
  const box = useRef<HTMLDivElement>(null)
  const near = useNearby(box)
  const watch = useMemo(() => site.seeded.map((seed) => seed.selector), [site])
  const source = useMemo(() => ({ html: site.html, mode: 'fixture' as const }), [site])
  const [focus, setFocus] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  return <div className="thumb" ref={box}>
    {near && <PagePreview source={source} title={site.title} pageWidth={560} still watch={watch} follow={focus}
      onMessage={(message) => {
        if (message.type !== 'layout') return
        const found = watch.map((selector) => message.watched[selector]?.rect).find((rect) => rect && rect.height > 0)
        if (found) setFocus((now) => now && now.y === found.y ? now : found)
      }}
      overlay={(layout, size) => {
        const order = new Set(layout.order.map((stop) => stop.selector))
        return <FocusPath {...size} stops={layout.order} marks={site.seeded.flatMap(({ kind, selector }) => {
          const rect = layout.watched[selector]?.rect
          return rect ? [{ selector, rect, tone: 'open' as const, skipped: isKeyboardKind(kind) && !order.has(selector) }] : []
        })}/>
      }}/>}
  </div>
}

export default function Sites() {
  const t = useText()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<Group | 'all'>('all')
  const entries = useMemo(() => developmentSites.map((site) => ({ site, groups: groupsFor(site) })), [])
  const wanted = query.trim().toLocaleLowerCase()
  const shown = entries.filter((entry) => (group === 'all' || entry.groups.includes(group))
    && (!wanted || [entry.site.title, ...entry.site.tasks.map((task) => task.goal), ...entry.site.seeded.flatMap(({ kind }) => t.barriers[kind])]
      .some((text) => text.toLocaleLowerCase().includes(wanted))))
  const filters = groups.filter((name) => entries.some((entry) => entry.groups.includes(name)))
  const reset = () => { setQuery(''); setGroup('all') }
  return <div className="sites">
    <header className="screen-head">
      <div><ScreenTitle page={t.nav.sites}>{t.sites.title}</ScreenTitle><p className="lead">{t.sites.line(entries.length)}</p></div>
      <label className="search"><Search aria-hidden="true"/><span className="visually-hidden">{t.sites.search}</span>
        <input type="search" value={query} placeholder={t.sites.search} onChange={(event) => setQuery(event.target.value)}/></label>
    </header>
    <fieldset className="filters"><legend className="visually-hidden">{t.sites.filter}</legend>
      {(['all', ...filters] as const).map((name) => <label key={name}>
        <input type="radio" name="group" checked={group === name} onChange={() => setGroup(name)}/>
        <span>{t.groups[name]}<b>{t.number(name === 'all' ? entries.length : entries.filter((entry) => entry.groups.includes(name)).length)}</b></span></label>)}
    </fieldset>
    <p className="visually-hidden" role="status">{t.sites.found(shown.length)}</p>
    {shown.length ? <ul className="site-grid">{shown.map(({ site }, index) => <li key={site.id} className={index === 0 && site.id === 'science-fair' ? 'site-main' : undefined}>
      <Link to={'/run/' + site.id} className="site" onClick={() => clearUnfinished(site.id)}>
        <Thumbnail site={site}/>
        <span className="site-text">
          <BarrierPicture kind={site.seeded[0]?.kind ?? 'none'}/>
          <span><strong lang="en">{site.title}</strong>
            <span>{site.seeded.length ? t.barriers[site.seeded[0].kind][0] : t.sites.clean}{site.seeded.length > 1 && <em>{t.sites.more(site.seeded.length - 1)}</em>}</span></span>
        </span>
      </Link>
    </li>)}</ul> : <div className="none"><BarrierPicture kind="missing-label"/><p>{t.sites.none}</p><button type="button" className="button" onClick={reset}>{t.sites.clear}</button></div>}
  </div>
}

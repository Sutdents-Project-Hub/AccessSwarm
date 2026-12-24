import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { scienceFair } from '../../sites/science-fair'
import { useText } from '../../i18n'
import { Keyboard } from '../art/Keyboard'
import type { LitKey } from '../art/Keyboard'
import { UnpluggedMouse } from '../art/Scenes'
import { useMedia } from '../hooks'
import { PageWindow } from '../parts'
import { FocusPath } from '../preview/FocusPath'
import { PagePreview } from '../preview/PagePreview'
import type { PagePreviewHandle } from '../preview/PagePreview'
import type { Rect, ViewKey, ViewLayout, ViewMessage } from '../preview/protocol'
import { Link, ScreenTitle } from '../router'
import { clearUnfinished } from '../run/store'

const source = { html: scienceFair.html, mode: 'fixture' } as const
const target = scienceFair.seeded[0].selector
const answer = '#confirmation'
const watch = [target, answer]
const lightKeys: Partial<Record<ViewKey, LitKey>> = { Tab: 'Tab', Enter: 'Enter', Shift: 'Shift' }

/** The visitor meets the barrier with their own key presses. Nothing here plays by itself. */
export function Home() {
  const t = useText()
  const small = useMedia('(max-width: 719px)')
  const preview = useRef<PagePreviewHandle>(null)
  const next = useRef<HTMLAnchorElement>(null)
  const [lit, setLit] = useState<ReadonlySet<LitKey>>(new Set())
  const [visited, setVisited] = useState<string[]>([])
  const [focused, setFocused] = useState<Rect | null>(null)
  const [skipped, setSkipped] = useState(false)
  const [stuck, setStuck] = useState(false)
  const layout = useRef<ViewLayout>(undefined)
  const previous = useRef<Rect | null>(null)
  const [start, setStart] = useState<Rect | null>(null)

  function light(key: ViewKey, shift: boolean, down: boolean) {
    const name = lightKeys[key]
    if (!name) return
    setLit((now) => {
      const after = new Set(now)
      if (down) after.add(name)
      else after.delete(name)
      if (name === 'Tab' && shift && down) after.add('Shift')
      if (name === 'Tab' && !down && !shift) after.delete('Shift')
      return after
    })
  }

  // The next screen and the engine load while the visitor tries the form.
  useEffect(() => {
    const timer = setTimeout(() => { void Promise.all([import('./Run'), import('../run/execute')]).catch(() => {}) }, 1200)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key in lightKeys) light(event.key as ViewKey, event.shiftKey, event.type === 'keydown')
    }
    const release = () => setLit(new Set())
    window.addEventListener('keydown', press)
    window.addEventListener('keyup', press)
    document.addEventListener('visibilitychange', release)
    return () => {
      window.removeEventListener('keydown', press)
      window.removeEventListener('keyup', press)
      document.removeEventListener('visibilitychange', release)
    }
  }, [])

  function receive(message: ViewMessage) {
    if (message.type === 'layout') {
      layout.current = message
      setStart((now) => now ?? message.watched[target]?.rect ?? null)
      setStuck(!!message.watched[answer]?.text && !message.watched[answer].text.includes('received'))
    } else if (message.type === 'key') light(message.key, message.shift, message.down)
    else if (message.type === 'leave') next.current?.focus()
    else if (message.type === 'focus') {
      const { selector, rect } = message
      if (!selector || !rect) { setLit(new Set()); return }
      const box = layout.current?.watched[target]?.rect
      const from = previous.current
      if (box && from && Math.min(from.y, rect.y) < box.y && Math.max(from.y, rect.y) > box.y) setSkipped(true)
      previous.current = rect
      setFocused(rect)
      setVisited((now) => now.includes(selector) ? now : [...now, selector])
    }
  }

  const overlay = useMemo(() => (seen: ViewLayout, size: { width: number; height: number }) => {
    const rects = new Map(seen.order.map((stop) => [stop.selector, stop.rect]))
    const order = seen.order.map((stop) => stop.selector)
    const stops = visited.filter((selector) => rects.has(selector)).sort((left, right) => order.indexOf(left) - order.indexOf(right))
      .map((selector) => ({ selector, rect: rects.get(selector)! }))
    const box = seen.watched[target]?.rect
    return <FocusPath {...size} moving stops={stops}
      marks={box && skipped ? [{ selector: target, rect: box, tone: 'open', skipped: true, label: stuck ? t.home.stuck : t.home.skipped }] : []}/>
  }, [visited, skipped, stuck, t])

  return <div className="home">
    <ScreenTitle page="AccessSwarm" first>{t.home.title}</ScreenTitle>
    <p className="lead">{t.home.line}</p>
    <section className="laptop" aria-label={t.home.frame}>
      <PageWindow title={<span lang="en">{scienceFair.title}</span>} className="laptop-screen" tone={skipped ? 'fail' : 'plain'}>
        <PagePreview source={source} title={t.home.frame} zoom={small ? 0.94 : 1.12} interactive watch={watch}
          overlay={overlay} onMessage={receive} handle={preview} follow={focused ?? start}/>
      </PageWindow>
      <div className="laptop-hinge" aria-hidden="true"/>
      <div className="laptop-deck">
        <Keyboard lit={lit} small={small} t={t} invite={visited.length === 0 ? 'Tab' : undefined} onPress={(key) => preview.current?.press(key)}/>
        <p className="deck-note" role="status">
          <span>{stuck ? t.home.stuck : skipped ? t.home.skipped : visited.length ? t.home.keepGoing : t.home.start}</span>
          <kbd>{t.home.leave}</kbd>
        </p>
      </div>
    </section>
    <Link ref={next} to="/run/science-fair" className="button button-primary button-large home-action" onClick={() => clearUnfinished(scienceFair.id)}>
      {t.home.action}<ArrowRight aria-hidden="true"/>
    </Link>
    <UnpluggedMouse className="home-mouse"/>
  </div>
}

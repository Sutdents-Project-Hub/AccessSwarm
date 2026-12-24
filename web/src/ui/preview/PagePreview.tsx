import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, Ref } from 'react'
import { useStable, useWidth } from '../hooks'
import { gutter } from './FocusPath'
import { openPage } from './frame'
import type { PageFrame, PageSource } from './frame'
import type { Rect, ReplayStep, ViewLayout, ViewMessage } from './protocol'

export interface PagePreviewHandle {
  /** Presses a key inside the page for visitors without a keyboard. */
  press(key: 'Tab' | 'ShiftTab' | 'Enter'): void
}

const sameStep = (left: ReplayStep, right: ReplayStep | undefined) =>
  !!right && left.selector === right.selector && left.action === right.action && left.value === right.value
const none: readonly never[] = []

/**
 * Shows a sandboxed page scaled to its container, with a layer for drawing on top.
 * The page is as tall as its content, so the drawing and the page always scroll together.
 */
export function PagePreview({
  source, title, zoom = 1, pageWidth, minHeight = 0, interactive = false, watch = none, replayed = none, follow, still = false, overlay, onMessage, onFail, handle, children, className = '',
}: {
  source: PageSource
  title: string
  /** Preferred scale. The page gets the width that fits, between 340 and 880 pixels. */
  zoom?: number
  pageWidth?: number
  /** Two pages laid over each other share the height of the taller one. */
  minHeight?: number
  interactive?: boolean
  watch?: readonly string[]
  replayed?: readonly ReplayStep[]
  /** Kept in view inside the scrolling window. */
  follow?: Rect | null
  /** A picture of a page: never scrolled by hand and never a Tab stop. */
  still?: boolean
  overlay?: (layout: ViewLayout, size: { width: number; height: number; scale: number }) => ReactNode
  onMessage?: (message: ViewMessage) => void
  onFail?: () => void
  handle?: Ref<PagePreviewHandle>
  children?: ReactNode
  className?: string
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const available = useWidth(scroller)
  const width = pageWidth ?? Math.round(Math.min(880, Math.max(340, available / zoom)))
  const full = width + (overlay ? gutter * 2 : 0)
  const scale = available ? available / full : 1
  const [layout, setLayout] = useState<ViewLayout>()
  const [ownHeight, setOwnHeight] = useState(640)
  const height = Math.min(12_000, Math.max(120, minHeight, ownHeight))
  const [epoch, setEpoch] = useState(0)
  const current = useRef<PageFrame>(undefined)
  const applied = useRef<ReplayStep[]>([])
  const opening = useRef(false)
  const latest = useStable({ watch, replayed, onMessage, onFail, title })
  const measured = available > 0

  /** Replays newly confirmed steps, or starts over from a fresh page when playback moved back. */
  function sync() {
    const page = current.current
    if (!page || opening.current) return
    const wanted = latest.current.replayed
    if (applied.current.every((step, index) => sameStep(step, wanted[index]))) {
      for (const step of wanted.slice(applied.current.length)) page.send({ type: 'replay', step })
      applied.current = [...wanted]
    } else setEpoch((value) => value + 1)
  }
  const syncLatest = useStable(sync)

  useEffect(() => {
    if (!host.current || !measured) return
    const abort = new AbortController()
    let page: PageFrame | undefined
    let armed = false
    let lastGrowth = 0
    let shownHeight = 0
    opening.current = true
    function reveal() {
      if (!page || abort.signal.aborted || current.current === page) return
      const previous = current.current
      current.current = page
      page.frame.style.opacity = '1'
      previous?.close()
      opening.current = false
      syncLatest.current()
    }
    void openPage(host.current, { html: source.html, mode: source.mode }, {
      title: latest.current.title, still: !interactive, signal: abort.signal,
      onError: () => { reveal(); latest.current.onFail?.() },
      onMessage(message) {
        if (abort.signal.aborted) return
        // The engine's own frames can hold focus during a run, and then the window sees no change.
        if (message.type === 'focus') giveBack.current()
        if (message.type === 'layout') {
          if (!armed) {
            armed = true
            applied.current = [...latest.current.replayed]
            page?.send({ type: 'watch', selectors: [...latest.current.watch] })
            for (const step of applied.current) page?.send({ type: 'replay', step })
            setTimeout(() => { reveal(); setLayout((now) => now ?? message) }, 90)
          }
          const growth = message.height - shownHeight
          // A page sized to its window would grow with every resize. Repeated equal steps are ignored.
          if (growth > 0 && growth < 40 && growth === lastGrowth) return
          lastGrowth = growth
          shownHeight = message.height
          if (latest.current.watch.every((selector) => selector in message.watched)) {
            setLayout(message)
            setOwnHeight(message.height)
          }
        }
        latest.current.onMessage?.(message)
      },
    }).then((opened) => {
      page = opened
      // Says in the markup what browsers do anyway: Tab moves from here into the page.
      if (opened && interactive) opened.frame.tabIndex = 0
      if (abort.signal.aborted) opened?.close()
    })
    return () => {
      abort.abort()
      // The frame stays visible until its replacement has drawn itself.
      if (page && current.current !== page) page.close()
    }
  }, [source.html, source.mode, epoch, measured, interactive, latest, syncLatest])

  // A page can still take focus, for example with a modal window. The visitor gets it back.
  const giveBack = useRef(() => {})
  useEffect(() => {
    if (interactive) return
    let last = document.activeElement
    const remember = (event: FocusEvent) => { if (event.target instanceof Element && event.target.localName !== 'iframe') last = event.target }
    giveBack.current = () => {
      const taken = document.activeElement
      if (!(taken instanceof HTMLElement) || !host.current?.contains(taken)) return
      if (last instanceof HTMLElement && last.isConnected) last.focus({ preventScroll: true })
      // The last control may be gone or switched off by now.
      if (document.activeElement === taken) taken.blur()
    }
    const later = () => setTimeout(() => giveBack.current())
    document.addEventListener('focusin', remember)
    window.addEventListener('blur', later)
    return () => {
      document.removeEventListener('focusin', remember)
      window.removeEventListener('blur', later)
    }
  }, [interactive])

  const watchKey = watch.join('\n')
  useEffect(() => {
    current.current?.send({ type: 'watch', selectors: watchKey ? watchKey.split('\n') : [] })
  }, [watchKey])

  useEffect(() => { syncLatest.current() }, [replayed, syncLatest])

  useImperativeHandle(handle, () => ({
    press(key) {
      const page = current.current
      if (!page) return
      page.frame.focus({ preventScroll: true })
      page.send({ type: 'press', key })
    },
  }), [])

  const top = follow ? follow.y + follow.height / 2 : undefined
  useLayoutEffect(() => {
    const box = scroller.current
    if (top === undefined || !box || box.scrollHeight <= box.clientHeight + 4) return
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    box.scrollTo({ top: top * scale - box.clientHeight / 2, behavior: calm ? 'auto' : 'smooth' })
  }, [top, scale, height])

  // Browsers make a scrolling box a Tab stop of its own. Inside an interactive page the controls already are.
  const access = interactive ? { tabIndex: -1 } : still ? {} : { tabIndex: 0, role: 'group', 'aria-label': title }
  return <div ref={scroller} className={'page-scroller ' + className} {...access}>
    <div className="page-canvas" style={{ height: height * scale }}>
      <div className="page-layer" style={{ width, height, left: (full - width) / 2 * scale, transform: 'scale(' + scale + ')' }}>
        <div ref={host} className="page-host" inert={!interactive}/>
        {layout && overlay && <div className="page-overlay">{overlay(layout, { width, height, scale })}</div>}
      </div>
      {children}
    </div>
  </div>
}

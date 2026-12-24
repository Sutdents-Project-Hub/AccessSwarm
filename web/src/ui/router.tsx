import { createContext, use, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentPropsWithRef, ReactNode } from 'react'

let navigated = false

const Router = createContext<{ path: string; go: (to: string, replace?: boolean) => void } | null>(null)

export function RouterProvider({ children }: { children: ReactNode }) {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => {
    const back = () => { navigated = true; setPath(location.pathname) }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  const value = useMemo(() => ({
    path,
    go(to: string, replace = false) {
      if (to === location.pathname) return
      navigated = true
      if (replace) history.replaceState(null, '', to)
      else history.pushState(null, '', to)
      scrollTo(0, 0)
      setPath(location.pathname)
    },
  }), [path])
  return <Router value={value}>{children}</Router>
}

export function useRouter() {
  const value = use(Router)
  if (!value) throw new Error('Missing router.')
  return value
}

export function Link({ to, onClick, ...props }: { to: string } & ComponentPropsWithRef<'a'>) {
  const { path, go } = useRouter()
  return <a {...props} href={to} aria-current={path === to ? 'page' : props['aria-current']} onClick={(event) => {
    onClick?.(event)
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    go(to)
  }}/>
}

/** Chinese has no spaces, so a long heading may only break after a comma or full stop. */
const phrases = (text: string) => /[，。]./.test(text)
  ? text.split(/(?<=[，。])/).map((phrase) => <span key={phrase} className="phrase">{phrase}</span>) : text

/**
 * The heading of a screen. It takes focus after a route change, so the next Tab continues from here.
 * `first` also does this on the first visit. The start screen uses it: its first Tab belongs in the form.
 */
export function ScreenTitle({ children, page, className, first = false }: { children: ReactNode; page: string; className?: string; first?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (navigated || first) heading.current?.focus({ preventScroll: true }) }, [first])
  useEffect(() => { document.title = page === 'AccessSwarm' ? page : page + ' · AccessSwarm' }, [page])
  return <h1 ref={heading} tabIndex={-1} className={className}>{typeof children === 'string' ? phrases(children) : children}</h1>
}

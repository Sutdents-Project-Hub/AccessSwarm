import type { ReactNode } from 'react'

/** The window drawn around every tested page, so it never reads as part of the app. */
export function PageWindow({ title, children, tone = 'plain', className = '', footer }: {
  title: ReactNode; children: ReactNode; tone?: 'plain' | 'ok' | 'fail'; className?: string; footer?: ReactNode
}) {
  return <div className={'page-window page-window-' + tone + ' ' + className}>
    <div className="page-bar"><i aria-hidden="true"/><i aria-hidden="true"/><i aria-hidden="true"/><span>{title}</span></div>
    {children}
    {footer}
  </div>
}

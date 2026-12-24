import type { ReactNode } from 'react'
import type { BarrierKind } from '../../engine/contracts'

const hop = <path className="hop" d="M5 30c0-22 38-22 38 0" strokeDasharray="4 5"/>
const pictures: Record<BarrierKind, ReactNode> = {
  'click-only-upload': <><rect x="11" y="21" width="26" height="18" rx="4"/><path d="M24 35V26m-4 4 4-4 4 4"/><path className="hop" d="M4 22C8 3 40 3 44 22" strokeDasharray="4 5"/></>,
  'custom-select': <><rect x="7" y="10" width="34" height="12" rx="4"/><path d="m30 14 3 3 3-3"/><path className="hop" d="M9 29h30M9 36h20" strokeDasharray="4 5"/></>,
  'focus-trap': <><rect x="7" y="8" width="34" height="32" rx="5"/><path className="hop" d="M31 24a8 8 0 1 1-3-6m3-4v5h-5"/></>,
  'unreachable-menu': <><path d="M8 13h32M8 22h32M8 31h14"/><path className="hop" d="m29 30 10 10m0-10L29 40"/></>,
  'missing-alt': <><rect x="6" y="9" width="36" height="30" rx="5"/><path d="m9 34 9-10 7 7"/><path className="hop" d="M28 19c0-6 9-6 9 0 0 4-4.500 4-4.500 8m0 5v.1"/></>,
  'missing-label': <><rect x="6" y="24" width="36" height="14" rx="4"/><path d="M12 28v6"/><path className="hop" d="M7 14h18" strokeDasharray="4 5"/></>,
  'low-contrast': <><path d="m7 36 8-23 8 23M10 28h10"/><path className="faint" d="m27 36 7-19 7 19m-12-6h10"/></>,
  'colour-only-status': <><circle cx="12" cy="24" r="6"/><circle className="hop" cx="26" cy="24" r="6" strokeDasharray="4 4"/><circle cx="40" cy="24" r="4.500"/></>,
  'very-small-text': <><path d="m6 38 11-29 11 29M10 28h14"/><path className="hop" d="m34 38 3.500-9 3.500 9m-6-3h5"/></>,
  'silent-error': <><path d="M8 9h32v22H23l-8 8v-8H8z"/><path className="hop" d="M24 14v8m0 4v.1"/></>,
  'drag-only-ordering': <><rect x="7" y="8" width="26" height="9" rx="3"/><rect x="7" y="31" width="26" height="9" rx="3"/><path className="hop" d="M40 12v24m-4-20 4-4 4 4m-8 16 4 4 4-4"/></>,
  'removed-focus-ring': <><rect x="13" y="17" width="22" height="14" rx="4"/><rect className="hop" x="6" y="10" width="36" height="28" rx="8" strokeDasharray="5 6"/></>,
  'unreachable-control': <><circle cx="8" cy="34" r="4"/><circle cx="40" cy="34" r="4"/><rect x="18" y="27" width="12" height="13" rx="3"/>{hop}</>,
  'failed-activation': <><path d="M38 10v13H12m8-8-8 8 8 8"/><path className="hop" d="m27 31 10 10m0-10L27 41"/></>,
  'failed-submit': <><path d="M41 8 7 21l13 6zM41 8 28 41l-8-14z"/><path className="hop" d="m7 33 8 8m0-8-8 8"/></>,
  'hover-menu': <><path d="M8 11h32"/><path className="hop" d="M13 19h22v18H13z" strokeDasharray="4 5"/><path d="m22 23 1 14 4-4h6z"/></>,
  axe: <><circle cx="22" cy="21" r="13"/><path d="m32 31 9 9"/><path className="hop" d="M22 14v8m0 5v.1"/></>,
}

export function BarrierPicture({ kind, className = '' }: { kind: BarrierKind | 'none'; className?: string }) {
  return <svg className={'pictogram ' + className} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    {kind === 'none' ? <><circle cx="24" cy="24" r="17"/><path className="ok" d="m16 25 6 6 11-13"/></> : pictures[kind] ?? pictures.axe}
  </svg>
}

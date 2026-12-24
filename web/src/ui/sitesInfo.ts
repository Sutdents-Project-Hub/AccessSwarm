import type { BarrierKind, Site } from '../engine/contracts'

export type Group = 'reach' | 'act' | 'see' | 'hear' | 'none'

export const groupOf: Record<BarrierKind, Exclude<Group, 'none'>> = {
  'click-only-upload': 'reach', 'unreachable-control': 'reach', 'hover-menu': 'reach', 'focus-trap': 'reach',
  'custom-select': 'act', 'unreachable-menu': 'act', 'failed-activation': 'act', 'failed-submit': 'act', 'drag-only-ordering': 'act',
  'low-contrast': 'see', 'very-small-text': 'see', 'colour-only-status': 'see', 'removed-focus-ring': 'see',
  'missing-alt': 'hear', 'missing-label': 'hear', 'silent-error': 'hear', axe: 'hear',
}
export const groups: readonly Group[] = ['reach', 'act', 'see', 'hear', 'none']

export const groupsFor = (site: Site): Group[] =>
  site.seeded.length ? [...new Set(site.seeded.map(({ kind }) => groupOf[kind]))] : ['none']

import { createTwoFilesPatch } from 'diff'
import { parse } from 'parse5'
import { focusSelector, splitTopLevel } from './hover'
import { inputHtml } from './contracts'
import type { Barrier, BarrierKind, Patch, Source } from './contracts'
import { attr, attributeEdit, elements, findElement, nodeSelector, nodeText } from './page/html'
import type { ElementNode } from './page/html'
import { correctTextColour, resetsOutline } from './repair/contrast'
import { addKeyboardTarget, closeWithEscape, nameRendered, releaseTab, reorderWithArrows } from './repair/keyboard'
import type { KeyboardTarget } from './repair/keyboard'
import { attributes, escapeHtml, freeId, insertAt, insertScript, insertStyle, parsed, visibleFocus, withHint, withStyle } from './repair/source'
import type { Context } from './repair/source'
import { idSelector } from './selector'

interface Strategy {
  id: string
  kinds: readonly BarrierKind[]
  apply(context: Context): string
  /** Controls that need an outline when the page removes the browser's own one. */
  outline?(context: Context): string
  /** Weaker on its own than a later rule for the same barrier. */
  partial?: boolean
  /** Asks a person to confirm, because a passing review cannot settle it. */
  confirm?: string
}

const clickKinds = ['failed-submit', 'hover-menu', 'click-only-upload', 'custom-select', 'unreachable-menu', 'failed-activation', 'unreachable-control'] as const

/** Elements that ARIA in HTML lets act as a button. Others keep their own meaning. */
const anyRole = ['div', 'span', 'p', 'b', 'i', 'em', 'strong', 'small', 'a', 'img']
const focusable = (node: ElementNode) => ['button', 'input', 'select', 'textarea', 'summary'].includes(node.tagName)
  || (node.tagName === 'a' && attr(node, 'href') !== undefined)
const heading = /^h[1-6]$/

function buttonRole(element: ElementNode): Record<string, string> {
  const nested = elements(element).some((child) => focusable(child) || attr(child, 'tabindex') !== undefined)
  if (attr(element, 'role') || nested || focusable(element) || !anyRole.includes(element.tagName)) return {}
  return element.tagName === 'img' && !attr(element, 'alt') ? {} : { role: 'button' }
}

function labelField({ element, related }: Context): ElementNode | undefined {
  if (element.tagName !== 'label') return
  const id = attr(element, 'for')
  const field = id !== undefined ? related.find((node) => attr(node, 'id') === id)
    : elements(element).find((node) => ['input', 'select', 'textarea'].includes(node.tagName))
  return field?.tagName === 'input' && ['file', 'checkbox', 'radio'].includes(attr(field, 'type') ?? '') ? field : undefined
}

/** What a key target needs to say about the keys. The page keeps the ones it already handles. */
function missingKeys(barrier: Barrier, element?: ElementNode): Pick<KeyboardTarget, 'keys'> {
  const { handledKeys = [] } = barrier
  if (!handledKeys.length) return {}
  // Enter is all that people expect of a link.
  if (handledKeys.length > 1 || (handledKeys[0] === 'enter' && element && attr(element, 'role') === 'link')) return { keys: [] }
  return { keys: handledKeys[0] === 'enter' ? [' '] : ['Enter'] }
}

const pathOf = (element: ElementNode, nodes: ElementNode[]) => {
  const id = attr(element, 'id')
  return id && nodes.filter((node) => attr(node, 'id') === id).length === 1 ? idSelector(id) : nodeSelector(element)
}

function revealHoverMenu(context: Context, outlined = false): string {
  const repair = context.barrier.hoverRepair
  if (!repair) return context.source.html
  const rules = repair.rules ?? [{ selector: repair.selector, declarations: repair.declarations }]
  const css = rules.flatMap(({ selector, declarations, media }) => {
    const reveal = focusSelector(selector)
    if (!reveal) return []
    const rule = reveal + ' { ' + declarations.trim() + ' }'
    return [media ? '@media ' + media + ' { ' + rule + ' }' : rule]
  })
  if (!css.length) return context.source.html
  if (outlined) css.push(':is(' + context.selector + ', ' + context.selector + ' *):focus-visible { ' + visibleFocus + ' }')
  const html = repair.focusable ? context.source.html : attributes(context, { tabindex: '0' })
  return insertStyle(html, css.join('\n')) ?? context.source.html
}

/** Moves the clickable words of a heading into a real button, so the heading stays a heading. */
function wrapHeading(context: Context): string {
  const { element, source: { html } } = context
  const start = element.sourceCodeLocation?.startTag?.endOffset
  const end = element.sourceCodeLocation?.endTag?.startOffset
  if (!heading.test(element.tagName) || start === undefined || end === undefined || !nodeText(element)
    || elements(element).some((child) => focusable(child) || ['div', 'p', 'ul', 'ol', 'section'].includes(child.tagName))) return html
  const state = ['aria-expanded', 'aria-controls', 'aria-pressed'].map((name) => attr(element, name) === undefined ? '' : name)
  // The page updates its state on the heading, where it does not belong. Leave that to a person instead of guessing.
  if (state.some(Boolean)) return html
  return html.slice(0, start) + '<button type="button" style="font: inherit; color: inherit; background: none; border: 0; padding: 0; text-align: inherit; cursor: pointer;">'
    + html.slice(start, end) + '</button>' + html.slice(end)
}

/** Shows the browser's own field to the keyboard while the label keeps its looks. */
function exposeField(context: Context): string {
  const field = labelField(context)
  if (!field) return context.source.html
  const input = pathOf(field, context.related)
  return insertStyle(context.source.html, [
    input + ' { display: inline-block !important; visibility: visible !important; position: absolute !important; width: 1px !important; height: 1px !important; margin: -1px !important; overflow: hidden !important; clip-path: inset(50%) !important; }',
    ':root:has(' + input + ':focus-visible) ' + context.selector + ' { outline: 3px solid currentColor !important; outline-offset: 2px; }',
  ].join('\n')) ?? context.source.html
}

/** A placeholder such as "e.g. A123456789" shows a format. It does not say what the field is for. */
function describesField(placeholder: string): boolean {
  return /\p{L}{2}/u.test(placeholder) && !/[\d@]|:\/\//.test(placeholder) && !/^\s*(?:e\.?\s?g\b|ex\b|example|such as|例|如[:：]|範例|范例)/i.test(placeholder)
}

const nameFrom = (hint: string) => hint.replace(/\s*(?:\.{3}|…)$/, '')

function labelFromText(context: Context): string {
  const { barrier: { nearbyText }, element, related, source: { html } } = context
  const owner = nearbyText && related.find((node) => pathOf(node, related) === nearbyText.selector)
  if (!nearbyText || !owner) return html
  if (nearbyText.bare) {
    const node = owner.childNodes.find((child) => 'value' in child && child.value.replace(/\s+/g, ' ').trim() === nearbyText.text)
    const place = node?.sourceCodeLocation
    if (!place) return html
    const id = freeId(related, 'field-name')
    const raw = html.slice(place.startOffset, place.endOffset)
    const [, before, text, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw)!
    const siblings = owner.childNodes.flatMap((child) => 'tagName' in child ? [child.tagName] : [])
    const tag = ['span', 'bdi', 'data'].find((name) => !siblings.includes(name)) ?? 'span'
    const wrapped = before + '<' + tag + ' id="' + id + '">' + text + '</' + tag + '>' + after
    return replaceRanges(html, [{ start: place.startOffset, end: place.endOffset, text: wrapped }], element, { 'aria-labelledby': id })
  }
  const id = attr(owner, 'id') || freeId(related, 'field-name')
  if (owner.tagName === 'label' && attr(owner, 'for') === undefined && !elements(owner).some(focusable)) {
    const field = attr(element, 'id') || freeId(related, 'field')
    return editBoth(html, owner, { for: field }, element, { id: field })
  }
  return editBoth(html, owner, { id }, element, { 'aria-labelledby': id })
}

function editBoth(html: string, first: ElementNode, one: Record<string, string>, second: ElementNode, two: Record<string, string>): string {
  // Edit from the end, so that the offsets of the earlier element stay valid.
  const [late, early] = [{ node: first, values: one }, { node: second, values: two }]
    .sort((left, right) => (right.node.sourceCodeLocation?.startOffset ?? 0) - (left.node.sourceCodeLocation?.startOffset ?? 0))
  return attributeEdit(early.node, early.values, attributeEdit(late.node, late.values, html))
}

function replaceRanges(html: string, [range]: { start: number; end: number; text: string }[], element: ElementNode, values: Record<string, string>): string {
  const replace = (text: string) => text.slice(0, range.start) + range.text + text.slice(range.end)
  return (element.sourceCodeLocation?.startOffset ?? 0) > range.start
    ? replace(attributeEdit(element, values, html)) : attributeEdit(element, values, replace(html))
}

/** The finding can name the item itself or a handle inside it. */
const listOf = ({ element, related }: Context) => {
  const above = (node?: ElementNode) => related.find((entry) => entry === node?.parentNode)
  let item: ElementNode | undefined = element
  while (item && attr(item, 'draggable') !== 'true') item = above(item)
  const parent = above(item)
  return parent && { parent, selector: pathOf(parent, related) }
}

function reorder(context: Context, direct: boolean): string {
  const list = listOf(context)
  if (!list) return context.source.html
  const html = withHint({ ...context, element: list.parent }, {
    en: 'Press the up or down arrow key to move an item.', hant: '按上下方向鍵可移動項目。', hans: '按上下方向键可移动项目。',
  })
  return insertScript(html, reorderWithArrows(list.selector, direct))
}

export const strategies: readonly Strategy[] = Object.freeze([
  {
    id: 'expose-native-input',
    kinds: clickKinds,
    apply: exposeField,
  },
  {
    id: 'restore-tab-stop',
    kinds: clickKinds,
    // The browser already handles the keys here. The page only took the control out of the Tab order.
    apply: (context) => focusable(context.element) && Number(attr(context.element, 'tabindex')) < 0 && context.barrier.handledKeys?.length !== 0
      ? attributes(context, { tabindex: '0' }) : context.source.html,
    outline: ({ selector }) => selector,
  },
  {
    id: 'add-focus-semantics',
    kinds: clickKinds,
    partial: true,
    apply: (context) => {
      const { barrier, element, source } = context
      if (barrier.hoverRepair || focusable(element) || heading.test(element.tagName) || labelField(context)) return source.html
      // The page answers one of the two keys. Focus alone would leave a button that ignores the other one.
      if (missingKeys(barrier, element).keys?.length) return source.html
      return attributes(context, { tabindex: '0', ...buttonRole(element) })
    },
    outline: ({ selector }) => selector,
  },
  {
    id: 'wrap-heading-button',
    kinds: clickKinds,
    apply: wrapHeading,
    outline: ({ selector }) => selector + ' > button',
  },
  {
    id: 'describe-image-from-caption',
    kinds: ['missing-alt'],
    apply: (context) => {
      const parent = context.related.find((node) => node === context.element.parentNode && node.tagName === 'figure')
      const text = (attr(context.element, 'title') || (parent && elements(parent).find((node) => node.tagName === 'figcaption')
        && elements(parent).filter((node) => node.tagName === 'figcaption').map(nodeText).join(' ')) || '').trim()
      return text ? attributes(context, { alt: text }) : context.source.html
    },
  },
  {
    id: 'label-from-visible-text',
    kinds: ['missing-label'],
    apply: labelFromText,
  },
  {
    id: 'label-from-field-hint',
    kinds: ['missing-label'],
    apply: (context) => {
      const hint = attr(context.element, 'placeholder')?.trim()
      // A technical name or a sample value would only look like a label.
      if (!hint || !describesField(hint)) return context.source.html
      return attributes(context, { 'aria-label': nameFrom(hint) })
    },
  },
  {
    id: 'expose-error-announcement',
    kinds: ['silent-error'],
    apply: (context) => attributes(context, { 'aria-live': 'assertive', 'aria-atomic': 'true' }),
  },
  {
    id: 'increase-text-size',
    kinds: ['very-small-text'],
    // Pages often shrink the root size, so rem alone cannot promise a readable result.
    apply: (context) => withStyle(context, 'font-size: max(14px, 0.875rem);'),
  },
  {
    id: 'restore-focus-indicator',
    kinds: ['removed-focus-ring'],
    apply: (context) => withStyle(context, 'outline: revert !important; outline-offset: 3px;'),
  },
  {
    id: 'increase-contrast',
    kinds: ['low-contrast'],
    apply: (context) => correctTextColour(context),
  },
  {
    id: 'increase-contrast-here',
    kinds: ['low-contrast'],
    apply: (context) => correctTextColour(context, true),
  },
  {
    id: 'show-status-text',
    kinds: ['colour-only-status'],
    apply: (context) => {
      const title = attr(context.element, 'title') || attr(context.element, 'aria-label')
      const end = context.element.sourceCodeLocation?.endTag?.endOffset
      if (!title || !end) return context.source.html
      return insertAt(context.source.html, end, ' ' + escapeHtml(title))
    },
  },
  {
    id: 'mirror-click-on-keyboard',
    kinds: clickKinds,
    apply: (context) => {
      const { barrier, element, selector, source } = context
      const missing = missingKeys(barrier, element)
      if (barrier.hoverRepair || missing.keys?.length === 0) return source.html
      const text = barrier.textEntry
      const html = text || focusable(element) ? source.html : attributes(context, { tabindex: '0', ...buttonRole(element) })
      return addKeyboardTarget(html, { selector, ...(barrier.kind === 'hover-menu' && { hover: true }), ...(text ? { text } : missing) })
    },
    outline: ({ selector }) => selector,
  },
  {
    id: 'reveal-menu-on-focus',
    kinds: ['hover-menu'],
    apply: (context) => revealHoverMenu(context),
  },
  {
    id: 'reveal-menu-with-visible-focus',
    kinds: ['hover-menu'],
    apply: (context) => revealHoverMenu(context, true),
  },
  {
    id: 'explain-tab-exit',
    kinds: ['focus-trap'],
    apply: (context) => context.barrier.trap?.undisclosed ? withHint(context, leaveHint) : context.source.html,
  },
  {
    id: 'allow-tab-exit',
    kinds: ['focus-trap'],
    apply: (context) => {
      const { trap } = context.barrier
      if (!trap || trap.undisclosed) return context.source.html
      return insertScript(withHint(context, leaveHint), releaseTab(context.selector, trap.reason === 'refocused'))
    },
  },
  {
    id: 'add-dialog-escape',
    kinds: ['focus-trap'],
    apply: (context) => context.barrier.trap ? context.source.html
      : insertScript(context.source.html, closeWithEscape(context.selector)),
  },
  {
    id: 'add-keyboard-reorder',
    kinds: ['drag-only-ordering'],
    apply: (context) => reorder(context, false),
    outline: (context) => (listOf(context)?.selector ?? 'body') + ' > [draggable="true"]',
  },
  {
    id: 'move-item-directly',
    kinds: ['drag-only-ordering'],
    confirm: 'The arrow keys move this item on screen, but the page did not react to a repeated drag. Check that the new order is also saved.',
    apply: (context) => reorder(context, true),
    outline: (context) => (listOf(context)?.selector ?? 'body') + ' > [draggable="true"]',
  },
] satisfies Strategy[])

const leaveHint = {
  en: 'Press Esc, then Tab to leave this field.', hant: '按 Esc 再按 Tab 即可離開此欄位。', hans: '按 Esc 再按 Tab 即可离开此字段。',
}

/** No start tag exists for content that the page draws itself, so the script has to find it. */
const rendered: Pick<Strategy, 'id'> & { apply(source: Source, barrier: Barrier): string; outline(barrier: Barrier): string } = {
  id: 'bind-rendered-control',
  apply: (source, barrier) => clickKinds.some((kind) => barrier.kind === kind) ? addKeyboardTarget(source.html, {
    ...(barrier.pattern ? { selector: barrier.pattern, all: true } : { selector: barrier.selector }),
    ...(barrier.kind === 'hover-menu' && { hover: true }), ...(barrier.textEntry ? { text: true } : missingKeys(barrier)),
  }) : source.html,
  outline: (barrier) => barrier.pattern ?? barrier.selector,
}

/** A field that the page draws itself gets its name when it appears. Only something the page never reuses may point at it. */
function nameRenderedField(html: string, { selector, nearbyText, pattern, hint }: Barrier): string {
  if (nearbyText && selector.startsWith('#')) return nameRendered(html, { selector, attribute: 'aria-label', value: nearbyText.text })
  return pattern && hint && describesField(hint) ? nameRendered(html, { selector: pattern, attribute: 'aria-label', value: nameFrom(hint) }) : html
}

export function unifiedDiff(before: string, after: string): string {
  return before === after ? '' : createTwoFilesPatch('before.html', 'after.html', before, after, undefined, undefined, { context: 3 })
}

const withFocus = '-with-visible-focus'
const outlinedName = (strategy: string) => strategy === 'reveal-menu-on-focus' ? 'reveal-menu-with-visible-focus' : strategy + withFocus
interface Proposal { strategy: string; after: string; confirm?: string; partial?: boolean }

/** Every rule that changes something for this barrier, in the order the developer tries them. */
function proposals(source: Source, barrier: Barrier): Proposal[] {
  const outlined = (proposal: Proposal, selector: string): Proposal[] => {
    const after = insertStyle(proposal.after, splitTopLevel(selector, /,/).map(({ text }) => text.trim() + ':focus-visible').join(', ')
      + ' { ' + visibleFocus + ' }')
    return after ? [proposal, { ...proposal, strategy: proposal.strategy + withFocus, after }] : [proposal]
  }
  const document = parse(source.html, { sourceCodeLocationInfo: true })
  const related = elements(document)
  const element = findElement(document, barrier.selector)
  const useful = ({ after }: Proposal) => after !== source.html && inputHtml.safeParse(after).success
  if (!element) {
    if (barrier.kind === 'missing-label') return [{ strategy: 'name-rendered-field', after: nameRenderedField(source.html, barrier) }].filter(useful)
    const after = rendered.apply(source, barrier)
    return after === source.html ? [] : outlined({ strategy: rendered.id, after }, rendered.outline(barrier)).filter(useful)
  }
  const selector = attr(element, 'id') && barrier.selector.startsWith('#') ? barrier.selector : nodeSelector(element)
  const context = { source, element, selector, related, barrier }
  return (strategies as readonly Strategy[]).filter((strategy) => strategy.kinds.includes(barrier.kind)).flatMap((strategy) => {
    const after = strategy.apply(context)
    if (after === source.html) return []
    const proposal = { strategy: strategy.id, after, ...(strategy.confirm && { confirm: strategy.confirm }), ...(strategy.partial && { partial: true }) }
    return strategy.outline ? outlined(proposal, strategy.outline(context)) : [proposal]
  }).filter(useful)
}

function toPatch(source: Source, barrier: Barrier, attempt: number, { strategy, after, confirm }: Proposal): Patch {
  return { id: barrier.id + '/' + attempt, barrierId: barrier.id, attempt, strategy, author: 'rules', ...(confirm && { confirm }),
    before: source.html, after, diff: unifiedDiff(source.html, after) }
}

/** `focusLost` means the last proposal worked but left focus invisible, so its outlined version goes next. */
export function proposeRule(source: Source, barrier: Barrier, attempt: number, tried: ReadonlySet<string>, options: {
  only?: string; focusLost?: string
} = {}): Patch | undefined {
  const open = proposals(source, barrier).filter(({ strategy }) => !tried.has(strategy) && (!options.only || strategy === options.only))
  const chosen = open.find(({ strategy }) => options.focusLost && strategy === outlinedName(options.focusLost))
    ?? open.find(({ strategy }) => options.only || !strategy.endsWith(withFocus))
  return chosen && toPatch(source, barrier, attempt, chosen)
}

/** The rule an experienced person would pick without testing it. Used by the stronger single-pass baseline. */
export function proposeBest(source: Source, barrier: Barrier): Patch | undefined {
  const all = proposals(source, barrier)
  const outline = resetsOutline(source.html, parsed(source.html))
  const best = all.find(({ partial, strategy }) => !partial && !strategy.endsWith(withFocus)) ?? all[0]
  const chosen = outline ? all.find(({ strategy }) => best && strategy === outlinedName(best.strategy)) ?? best : best
  return chosen && toPatch(source, barrier, 1, chosen)
}

import { createTwoFilesPatch } from 'diff'
import { parse } from 'parse5'
import { revealDeclaration, simpleHoverSelector } from './hover'
import { inputHtml } from './contracts'
import type { Barrier, BarrierKind, Patch, Source } from './contracts'
import { attr, attributeEdit, elements, findElement, nodeSelector, nodeText } from './page/html'
import type { ElementNode } from './page/html'

interface Context {
  source: Source
  element: ElementNode
  selector: string
  related: ElementNode[]
  barrier: Barrier
}

interface Strategy {
  id: string
  kinds: readonly BarrierKind[]
  apply(context: Context): string
}

function attributes({ source, element }: Context, values: Record<string, string>): string {
  return attributeEdit(element, values, source.html)
}

function withStyle(context: Context, rules: string): string {
  const before = attr(context.element, 'style') ?? ''
  return attributes(context, { style: before + (before.trimEnd().endsWith(';') || !before ? ' ' : '; ') + rules })
}

function scriptAfterEdit(context: Context, html: string, code: string): string {
  return script({ ...context, source: { ...context.source, html },
    related: elements(parse(html, { sourceCodeLocationInfo: true })) }, code)
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function script(context: Context, body: string): string {
  const opening = '(() => {\nconst control = document.querySelector('
    + JSON.stringify(context.selector).replace(/</g, '\\u003c') + ');\nif (!control) return;\n'
  const block = '\n<script>\n' + opening + body + '\n})();\n</script>\n'
  const bodyNode = context.related.find((node) => node.tagName === 'body')
  const offset = bodyNode?.sourceCodeLocation?.endTag?.startOffset ?? context.source.html.length
  return context.source.html.slice(0, offset) + block + context.source.html.slice(offset)
}

const clickKinds = ['failed-submit', 'hover-menu', 'click-only-upload', 'custom-select', 'unreachable-menu', 'failed-activation', 'unreachable-control'] as const

function revealHoverMenu(context: Context, restoreFocus = false): string {
  const repair = context.barrier.hoverRepair
  const parts = repair && simpleHoverSelector.exec(repair.selector)
  if (!repair || !parts || !revealDeclaration.test(repair.declarations)) return context.source.html
  const html = attributes(context, { tabindex: '0' })
  const document = parse(html, { sourceCodeLocationInfo: true })
  const head = elements(document).find((node) => node.tagName === 'head')
  const body = elements(document).find((node) => node.tagName === 'body')
  const offset = head?.sourceCodeLocation?.endTag?.startOffset ?? body?.sourceCodeLocation?.startTag?.endOffset
  if (offset === undefined) return context.source.html
  const reveal = parts[1] + ':focus-within ' + parts[2]
  const focus = restoreFocus
    ? '\n' + parts[1] + ':focus-visible, ' + reveal + ' :is(a,button,input,select,textarea,[tabindex]):focus-visible { outline: revert !important; outline-offset: 3px; }'
    : ''
  const css = reveal + ' { ' + repair.declarations + ' }' + focus
  return html.slice(0, offset) + '\n<style>' + css + '</style>\n' + html.slice(offset)
}

function activation(hover: boolean) {
  return `function activateControl() {
  const event = { bubbles: true, cancelable: true, composed: true, button: 0, detail: 1 };${hover ? `
  const chain = [];
  for (let node = control; node; node = node.parentElement) chain.unshift(node);
  control.dispatchEvent(new PointerEvent('pointerover', { ...event, pointerType: 'mouse' }));
  for (const node of chain) node.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
  control.dispatchEvent(new MouseEvent('mouseover', event));
  for (const node of chain) node.dispatchEvent(new MouseEvent('mouseenter'));
  control.dispatchEvent(new PointerEvent('pointermove', { ...event, pointerType: 'mouse' }));
  control.dispatchEvent(new MouseEvent('mousemove', event));` : ''}
  control.dispatchEvent(new PointerEvent('pointerdown', { ...event, pointerType: 'mouse', buttons: 1 }));
  control.dispatchEvent(new MouseEvent('mousedown', { ...event, buttons: 1 }));
  control.dispatchEvent(new PointerEvent('pointerup', { ...event, pointerType: 'mouse' }));
  control.dispatchEvent(new MouseEvent('mouseup', event));
  control.click();
}
control.addEventListener('keydown', (event) => {
  if (event.target !== control || event.repeat || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'Enter') activateControl();
});
control.addEventListener('keyup', (event) => {
  if (event.target !== control || event.key !== ' ') return;
  event.preventDefault();
  activateControl();
});`
}

// No start tag exists for a runtime insertion. Bind only the observed, stable id.
function bindDynamic(source: Source, barrier: Barrier): string | undefined {
  if (!barrier.dynamic || !/^#[A-Za-z_][\w-]*$/.test(barrier.selector)
    || !clickKinds.some((kind) => barrier.kind === kind)) return
  const block = `
<script>
(() => {
  const bound = new WeakSet();
  function bind() {
    const control = document.querySelector(${JSON.stringify(barrier.selector)});
    if (!control || bound.has(control)) return;
    bound.add(control);
    if (control.tabIndex < 0) control.tabIndex = 0;
    ${activation(barrier.kind === 'hover-menu').replaceAll('\n', '\n    ')}
  }
  bind();
  new MutationObserver(bind).observe(document.body, { subtree: true, childList: true });
})();
</script>
`
  const body = elements(parse(source.html, { sourceCodeLocationInfo: true })).find((node) => node.tagName === 'body')
  const offset = body?.sourceCodeLocation?.endTag?.startOffset ?? source.html.length
  return source.html.slice(0, offset) + block + source.html.slice(offset)
}

export const strategies: readonly Strategy[] = Object.freeze([
  {
    id: 'add-focus-semantics',
    kinds: clickKinds,
    apply: (context) => {
      if (context.barrier.hoverRepair) return context.source.html
      const native = ['button', 'select', 'textarea', 'input', 'summary', 'tr', 'td', 'th', 'li']
      const nestedControl = elements(context.element).some((child) => ['button', 'input', 'select', 'textarea', 'summary'].includes(child.tagName)
        || (child.tagName === 'a' && attr(child, 'href') !== undefined)
        || attr(child, 'tabindex') !== undefined)
      if (native.includes(context.element.tagName) || nestedControl || (context.element.tagName === 'a' && attr(context.element, 'href') !== undefined)) {
        return attributes(context, { tabindex: '0' })
      }
      return attributes(context, { tabindex: '0', role: attr(context.element, 'role') || 'button' })
    },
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
    id: 'label-from-field-hint',
    kinds: ['missing-label'],
    apply: (context) => {
      const hint = attr(context.element, 'placeholder') || attr(context.element, 'name')
      if (!hint) return context.source.html
      return attributes(context, { 'aria-label': hint.replace(/[_-]+/g, ' ').trim() })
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
    apply: (context) => withStyle(context, 'font-size: 1rem !important;'),
  },
  {
    id: 'restore-focus-indicator',
    kinds: ['removed-focus-ring'],
    apply: (context) => withStyle(context, 'outline: revert !important; outline-offset: 3px;'),
  },
  {
    id: 'increase-contrast',
    kinds: ['low-contrast'],
    apply: (context) => withStyle(context, 'color: #172033 !important; background-color: #fff !important;'),
  },
  {
    id: 'show-status-text',
    kinds: ['colour-only-status'],
    apply: (context) => {
      const title = attr(context.element, 'title') || attr(context.element, 'aria-label')
      const end = context.element.sourceCodeLocation?.endTag?.endOffset
      if (!title || !end) return context.source.html
      return context.source.html.slice(0, end) + ' ' + escapeHtml(title) + context.source.html.slice(end)
    },
  },
  {
    id: 'mirror-click-on-keyboard',
    kinds: clickKinds,
    apply: (context) => {
      if (context.barrier.hoverRepair) return context.source.html
      return scriptAfterEdit(context, strategies[0].apply(context), activation(context.barrier.kind === 'hover-menu'))
    },
  },
  {
    id: 'reveal-menu-on-focus',
    kinds: ['hover-menu'],
    apply: revealHoverMenu,
  },
  {
    id: 'reveal-menu-with-visible-focus',
    kinds: ['hover-menu'],
    apply: (context) => revealHoverMenu(context, true),
  },
  {
    id: 'allow-tab-exit',
    kinds: ['focus-trap'],
    apply: (context) => {
      if (!context.barrier.trap) return context.source.html
      const hint = 'Press Escape then Tab or Shift+Tab to leave this field.'
      const html = attributes(context, { 'data-tab-exit': 'Escape',
        'aria-description': [attr(context.element, 'aria-description'), hint].filter(Boolean).join(' ') })
      return scriptAfterEdit(context, html, `let exit = false;
control.addEventListener('keydown', (event) => {
  if (event.target !== control) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopImmediatePropagation();
    exit = true;
  } else if (event.key === 'Tab' && exit) {
    exit = false;
    event.stopImmediatePropagation();${context.barrier.trap.reason === 'refocused' ? `
    const release = event => event.stopImmediatePropagation();
    for (const type of ['blur', 'focusout']) {
      control.addEventListener(type, release, { capture: true, once: true });
      setTimeout(() => control.removeEventListener(type, release, true), 0);
    }` : ''}
  } else if (event.key !== 'Shift') exit = false;
}, true);
control.addEventListener('blur', () => { exit = false; }, true);`)
    },
  },
  {
    id: 'add-dialog-escape',
    kinds: ['focus-trap'],
    apply: (context) => context.barrier.trap ? context.source.html : script(context, `const dialog = control.closest('dialog,[role="dialog"]');
if (!dialog) return;
let trigger;
document.addEventListener('click', (event) => {
  if (!dialog.contains(event.target)) trigger = event.target.closest('button,[role="button"],a[href]');
}, true);
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !dialog.contains(event.target)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (dialog instanceof HTMLDialogElement) dialog.close();
  else dialog.hidden = true;
  trigger?.focus();
}, true);`),
  },
  {
    id: 'add-keyboard-reorder',
    kinds: ['drag-only-ordering'],
    apply: (context) => scriptAfterEdit(context, attributes(context, { tabindex: '0' }), `const item = control.closest('[draggable="true"]');
if (!item) return;
control.addEventListener('keydown', (event) => {
  if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
  const sibling = event.key === 'ArrowUp' ? item.previousElementSibling : item.nextElementSibling;
  if (!sibling?.matches('[draggable="true"]')) return;
  event.preventDefault();
  if (event.key === 'ArrowUp') sibling.before(item);
  else sibling.after(item);
  control.focus();
  const announcement = item.parentElement.parentElement.querySelector('[role="status"]');
  if (announcement) announcement.textContent = 'Moved to position ' + (Array.from(item.parentElement.children).indexOf(item) + 1);
});`),
  },
])

export function unifiedDiff(before: string, after: string): string {
  return before === after ? '' : createTwoFilesPatch('before.html', 'after.html', before, after, undefined, undefined, { context: 3 })
}

export function proposeRule(source: Source, barrier: Barrier, attempt: number, tried: ReadonlySet<string>, onlyStrategy?: string): Patch | undefined {
  const document = parse(source.html, { sourceCodeLocationInfo: true })
  const element = findElement(document, barrier.selector)
  if (!element) {
    const strategy = 'bind-rendered-control'
    if (tried.has(strategy) || (onlyStrategy && onlyStrategy !== strategy)) return
    const after = bindDynamic(source, barrier)
    if (!after || !inputHtml.safeParse(after).success) return
    return { id: barrier.id + '/' + attempt, barrierId: barrier.id, attempt, strategy,
      author: 'rules', before: source.html, after, diff: unifiedDiff(source.html, after) }
  }
  const selector = attr(element, 'id') && barrier.selector.startsWith('#') ? barrier.selector : nodeSelector(element)
  const context = { source, element, selector, related: elements(document), barrier }
  for (const strategy of strategies) {
    if (!strategy.kinds.includes(barrier.kind) || tried.has(strategy.id) || (onlyStrategy && strategy.id !== onlyStrategy)) continue
    const after = strategy.apply(context)
    if (after === source.html || !inputHtml.safeParse(after).success) continue
    return {
      id: barrier.id + '/' + attempt, barrierId: barrier.id, attempt, strategy: strategy.id,
      author: 'rules', before: source.html, after, diff: unifiedDiff(source.html, after),
    }
  }
}

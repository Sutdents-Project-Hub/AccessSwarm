import { insertScript, literal } from './source'

export interface KeyboardTarget {
  selector: string
  /** Every match is a control of its own, for example the rows of a list that the page draws itself. */
  all?: boolean
  hover?: boolean
  /** Typing stays untouched, so only the down arrow opens the list. */
  text?: boolean
  /** Only these keys are missing. Without this, both Enter and Space are. */
  keys?: ('Enter' | ' ')[]
}

const note = '// Keyboard access for controls that only reacted to the mouse.'
const listStart = '  const targets = [\n'
const listEnd = '\n  ];'

const helper = `  const plain = 'div,span,p,b,i,em,strong,small,a:not([href]),img[alt]:not([alt=""])';
  const inner = 'a[href],button,input,select,textarea,summary,[tabindex]';
  const bound = new WeakSet();
  const named = new Set();
  let last;

  function press(control, hover) {
    const event = { bubbles: true, cancelable: true, composed: true, button: 0, detail: 1 };
    const pointer = (type, more) => control.dispatchEvent(new PointerEvent(type, { ...event, pointerType: 'mouse', ...more }));
    const mouse = (type, more) => control.dispatchEvent(new MouseEvent(type, { ...event, ...more }));
    if (hover) {
      const chain = [];
      for (let node = control; node; node = node.parentElement) chain.unshift(node);
      pointer('pointerover');
      for (const node of chain) node.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
      mouse('mouseover');
      for (const node of chain) node.dispatchEvent(new MouseEvent('mouseenter'));
      pointer('pointermove');
      mouse('mousemove');
    }
    pointer('pointerdown', { buttons: 1 });
    mouse('mousedown', { buttons: 1 });
    pointer('pointerup');
    mouse('mouseup');
    control.click();
  }

  // When the page redraws the control that was just used, continue from its replacement.
  function restoreFocus() {
    if (!last || last.control.isConnected) return;
    const next = document.querySelectorAll(last.target.selector)[last.index];
    if (next && document.activeElement === document.body) next.focus();
    last = undefined;
  }

  function bind(control, target, index) {
    bound.add(control);
    if (control.tabIndex < 0) control.tabIndex = 0;
    if (!control.hasAttribute('role') && control.matches(plain)) named.add(control);
    const keys = target.text ? ['ArrowDown'] : target.keys ?? ['Enter', ' '];
    const activate = () => {
      last = { control, target, index };
      press(control, target.hover);
      restoreFocus();
    };
    control.addEventListener('keydown', (event) => {
      if (event.target !== control || !keys.includes(event.key)) return;
      if (target.text && control.getAttribute('aria-expanded') === 'true') return;
      event.preventDefault();
      if (!event.repeat && event.key !== ' ') activate();
    });
    control.addEventListener('keyup', (event) => {
      if (event.target !== control || event.key !== ' ' || !keys.includes(' ')) return;
      event.preventDefault();
      activate();
    });
  }

  function update() {
    for (const target of targets) {
      if (!target.all && target.control?.isConnected) continue;
      const found = [...document.querySelectorAll(target.selector)].slice(0, target.all ? undefined : 1);
      if (!target.all) target.control = found[0];
      found.forEach((control, index) => { if (!bound.has(control)) bind(control, target, index); });
    }
    // A control with other controls inside must not be called a button, or screen readers skip what is in it.
    for (const control of named) {
      if (!control.isConnected || ![null, 'button'].includes(control.getAttribute('role'))) named.delete(control);
      else if (control.querySelector(inner)) control.removeAttribute('role');
      else control.setAttribute('role', 'button');
    }
    restoreFocus();
  }

  document.addEventListener('focusin', (event) => { if (last && event.target !== last.control) last = undefined; });
  update();
  new MutationObserver(update).observe(document.documentElement, { childList: true, subtree: true });`

/** One script serves every repair of the same kind. Later repairs only add a line to its list. */
function addToScript(html: string, title: string, list: string, item: unknown, code: string): string {
  const entry = '    ' + literal(item)
  const at = html.indexOf(title)
  const start = at < 0 ? -1 : html.indexOf(list, at)
  const end = start < 0 ? -1 : html.indexOf(listEnd, start)
  if (end < 0) return insertScript(html, title + '\n(() => {\n' + list + entry + ',' + listEnd + '\n' + code + '\n})();')
  if (html.slice(start, end).includes(entry)) return html
  return html.slice(0, end) + '\n' + entry + ',' + html.slice(end)
}

export const addKeyboardTarget = (html: string, target: KeyboardTarget) => addToScript(html, note, listStart, target, helper)

/** Gives a name to something that no start tag exists for, because the page draws it itself. */
export const nameRendered = (html: string, name: { selector: string; attribute: 'alt' | 'aria-label'; value: string }) =>
  addToScript(html, '// Names for pictures and fields that the page draws itself.', '  const names = [\n', name, `  function update() {
    for (const { selector, attribute, value } of names) {
      for (const part of document.querySelectorAll(selector)) if (!part.hasAttribute(attribute)) part.setAttribute(attribute, value);
    }
  }
  update();
  new MutationObserver(update).observe(document.documentElement, { childList: true, subtree: true });`)

/** Lets Escape followed by Tab leave a field that keeps the Tab key for itself. */
export const releaseTab = (selector: string, refocused: boolean) => `// Escape, then Tab, leaves this field.
(() => {
  const selector = ${literal(selector)};
  let leaving = false;
  window.addEventListener('keydown', (event) => {
    if (!(event.target instanceof Element) || !event.target.matches(selector)) return;
    if (event.key === 'Escape') leaving = true;
    else if (event.key === 'Tab' && leaving) {
      leaving = false;
      event.stopImmediatePropagation();${refocused ? `
      // The page would pull focus back as soon as it moves.
      const hold = (moved) => moved.stopImmediatePropagation();
      for (const type of ['blur', 'focusout', 'focus', 'focusin']) {
        window.addEventListener(type, hold, { capture: true, once: true });
        setTimeout(() => window.removeEventListener(type, hold, true), 0);
      }` : ''}
    } else if (event.key !== 'Shift') leaving = false;
  }, true);
})();`

/** Uses the dialog's own close button first, so that the page keeps its own state. */
export const closeWithEscape = (selector: string) => `// Escape closes this dialog.
(() => {
  const inside = document.querySelector(${literal(selector)});
  let dialog = inside?.closest('dialog,[role="dialog"],[role="alertdialog"],[aria-modal="true"]');
  for (let node = inside; !dialog && node && node !== document.body; node = node.parentElement) {
    if (getComputedStyle(node).position === 'fixed') dialog = node;
  }
  if (!dialog) return;
  const shown = () => dialog.getClientRects().length > 0 && getComputedStyle(dialog).visibility === 'visible';
  const closes = /^(?:close|cancel|dismiss|no thanks|not now|[x\\u00d7\\u2715\\u2716]|\\u95dc\\u9589|\\u5173\\u95ed|\\u53d6\\u6d88)/i;
  const words = (button) => (button.getAttribute('aria-label') || button.textContent || button.title || '').trim();
  let opener;
  document.addEventListener('focusin', (event) => { if (!shown() && !dialog.contains(event.target)) opener = event.target; });
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !shown() || !dialog.contains(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const button = [...dialog.querySelectorAll('button,a,[role="button"],[data-close],[data-dismiss],.close')]
      .find((item) => item.matches('[data-close],[data-dismiss],.close') || closes.test(words(item)));
    button?.click();
    if (shown()) {
      if (dialog instanceof HTMLDialogElement) dialog.close();
      else dialog.hidden = true;
    }
    if (!shown() && (document.activeElement === document.body || dialog.contains(document.activeElement))) opener?.focus();
  }, true);
})();`

/** Repeats the drag that a mouse would make, so the page saves the new order itself. `direct` moves the item instead. */
export const reorderWithArrows = (list: string, direct: boolean) => `// The up and down arrow keys move an item in this list.
(() => {
  const selector = ${literal(list)};
  const handles = 'button,a[href],[tabindex]';
  const items = () => [...document.querySelectorAll(selector + ' > [draggable="true"]')];
  function update() {
    for (const item of items()) if (item.tabIndex < 0 && !item.querySelector(handles)) item.tabIndex = 0;
  }
${direct ? `  function move(item, target) {
    target.before(item);
  }` : `  function move(item, target) {
    const data = new DataTransfer();
    const box = target.getBoundingClientRect();
    const send = (node, type) => node.dispatchEvent(new DragEvent(type, {
      bubbles: true, cancelable: true, composed: true, dataTransfer: data, clientX: box.left + box.width / 2, clientY: box.top + box.height / 4,
    }));
    if (!send(item, 'dragstart')) return;
    send(target, 'dragenter');
    if (!send(target, 'dragover')) send(target, 'drop');
    send(item, 'dragend');
  }`}
  window.addEventListener('keydown', (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const before = items();
    const index = before.findIndex((item) => item.contains(event.target));
    const goal = index + step;
    if (!step || index < 0 || !before[goal] || event.target.matches('input,select,textarea,[contenteditable]')) return;
    const place = [before[index], ...before[index].querySelectorAll('*')].indexOf(event.target);
    event.preventDefault();
    const status = document.querySelector(selector)?.parentElement.querySelector('[role="status"]');
    const message = status?.textContent;
    // Moving down is the same as moving the next item up.
    if (step < 0) move(before[index], before[goal]);
    else move(before[goal], before[index]);
    update();
    const moved = items()[goal];
    if (moved) [moved, ...moved.querySelectorAll('*')][place]?.focus();
    if (status && status.textContent === message) status.textContent = 'Moved to position ' + (goal + 1);
  });
  update();
  new MutationObserver(update).observe(document.documentElement, { childList: true, subtree: true });
})();`

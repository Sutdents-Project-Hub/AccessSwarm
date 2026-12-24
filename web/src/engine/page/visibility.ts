const style = getComputedStyle.bind(window)

/** Takes part in layout and can receive focus. Transparent content still counts. */
export function rendered(element: Element): boolean {
  return element.getClientRects().length > 0 && style(element).visibility === 'visible' && !element.closest('[inert]')
}

function opacity(element: Element): number {
  let value = 1
  for (let node: Element | null = element; node && value > 0; node = node.parentElement) value *= Number(style(node).opacity)
  return value
}

/** Something a sighted visitor can see, including the opacity of every ancestor. */
export function visible(element: Element): boolean {
  return rendered(element) && opacity(element) >= 0.1
}

/** Stricter than `visible`: excludes text moved off screen or clipped to a point for screen readers. */
export function readable(element: Element): boolean {
  if (!visible(element)) return false
  const box = element.getBoundingClientRect()
  const { clipPath, clip, fontSize } = style(element)
  return box.width > 2 && box.height > 2 && box.right + scrollX > 0 && box.bottom + scrollY > 0
    && !/inset\((?:50|100)%/.test(clipPath) && !/^rect\((?:0px|1px)/.test(clip) && Number.parseFloat(fontSize) >= 9
}

/** A native field hidden visually on purpose. Its label then has to show the focus. */
export function visuallyHidden(element: Element): boolean {
  const box = element.getBoundingClientRect()
  return !visible(element) || box.width <= 2 || box.height <= 2 || /inset\((?:50|100)%/.test(style(element).clipPath)
}

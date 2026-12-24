import { originalAddress } from './protocol'

const read = Element.prototype.getAttribute

/** The address as the visitor wrote it, unless a script has given the link another one since. */
function addressOf(link: Element): string | undefined {
  return read.call(link, 'href') === '#' ? read.call(link, originalAddress) || undefined : undefined
}

/**
 * Page scripts often read a link's address to decide what a click does, as single-page routers do. They get the original one,
 * while the browser keeps `#` and cannot leave the page.
 */
export function installOriginalAddresses() {
  Element.prototype.getAttribute = function (this: Element, name: string) {
    return (String(name).toLowerCase() === 'href' ? addressOf(this) : undefined) ?? read.call(this, name)
  }
  for (const type of [HTMLAnchorElement, HTMLAreaElement]) {
    for (const part of ['href', 'origin', 'protocol', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'] as const) {
      const native = Object.getOwnPropertyDescriptor(type.prototype, part)
      if (!native?.get) continue
      const { get } = native
      Object.defineProperty(type.prototype, part, {
        ...native,
        get(this: HTMLAnchorElement | HTMLAreaElement) {
          const address = addressOf(this)
          if (address !== undefined) try { return new URL(address, document.baseURI)[part] } catch { /* Not an address the browser can read. */ }
          return get.call(this)
        },
      })
    }
  }
}

# Page data and privacy

- HTML that a user pastes or opens stays in the browser tab. It is not logged, and it is not uploaded unless the user agrees to ask GPT about that page. Then parts of its code go to OpenAI.
- It runs in a sandboxed frame with an opaque origin and no network access, as described in [architecture.md](architecture.md).
- Pages up to 1 MB are accepted. Larger ones are refused with a clear message.
- A site's other files are written into a copy of the page until it reaches 900 KB. Styles and scripts go first, then pictures from small to large. Files that no longer fit are named.
- The app sets no cookies and uses no analytics.
- Command line runs write reports to the folder the user names. Test only pages you own or may test.

| Place | Key | Content | Removed |
| --- | --- | --- | --- |
| Local storage | `accessswarm.language` | `en` or `zh-Hant` | By clearing site data |
| Session storage | `accessswarm.page` | The user's own page with its files, its title and the original tags of those files | With the tab, by **Remove** next to the page name, or by **Remove my page** after a stopped check |
| Session storage | `accessswarm.words` | Picture descriptions the user wrote for that page | With the page |
| Session storage | `accessswarm.run` | The finished check of that page, so a reload keeps the result | With the page |

When a result is too large for the browser, the page and the descriptions stay and the next check uses them again. If they do not fit either, the result screen says so and asks the user to download the page.

A browser that reopens a closed tab can bring its session storage back. Reduced motion follows the system setting and is not stored.

# Design

Pictures first, then pictures with a few words, then text. It should feel like a finished product, not a report.

## Look

Matches the proposal slides: deep navy, mint for a path that works, amber for a barrier.

| Token | Value | Use |
| --- | --- | --- |
| `bg` | `#0A1F3A` | App background |
| `surface` | `#14294A` | Panels |
| `raised` | `#253B5E` | Cards, controls |
| `text` / `muted` | `#F7FAFF` / `#B9C6DA` | |
| `path-ok` | `#98E2CF` | Working focus path, passed |
| `barrier` | `#FFBE5C` | Skipped or blocked |
| `fail` | `#FF9C8F` | Rejected review |

Check every pair for 4.5:1, or 3:1 for large text and graphics. Working and broken paths also differ by line style (solid, dashed) and icon.

Type: Atkinson Hyperlegible Next for the interface and Atkinson Hyperlegible Mono for code. Both were made for low-vision readers (SIL OFL). Chinese uses the system font. Body 16 px or larger. Lucide icons, no emoji. Radius 12, 8 px spacing.

## Signature visual: the focus path

Numbered dots appear on the page where focus lands, joined by a line. A skipped control has a dashed amber outline and the line visibly jumps over it. After the repair the line passes through it in mint. This picture is the hero, the thumbnail of each site and the share image.

## Screens

| Route | First thing you see | Main action |
| --- | --- | --- |
| `/` | A large working copy of the sign-up form, with a drawn keyboard underneath that lights up as you press Tab and Enter. One line: "Can you submit without a mouse?" | **Send in the swarm** |
| `/run/:site` | Page on the left with the live focus path. Three agents on the right, one active at a time, each with one short current action. A card travels between them, and visibly goes back on a rejection. | **Approve the fix** |
| `/run/:site/result` | Before and after with a draggable divider that also works by keyboard. Diff and test log open below. | **Download patch** |
| `/sites` | Grid of page thumbnails with their broken path and barrier icon | Pick one |
| `/your-page` | Drop area with a drawn page. Paste is the second option. | **Check my page** |
| `/results` | Three big rows of task tokens, one per method, filled when the task was finished | Open the data |

Navigation: Try it, Sites, Your page, Results. Sidebar on wide screens, bottom bar on phones. On a phone the page is on top and the agents are in a sheet.

## Words

- Say what happened to the person: "Enter does nothing here", not "WCAG 2.1.1 failure". Rule numbers go in details.
- One heading and at most one supporting line above the fold.
- Agents speak in one line of ten words or fewer, with real values.

## Motion

Focus dots move 200 ms each. Cards travel 250 ms. A speed control and a Skip button are always available. With reduced motion, show the final state of each step.

## Accessibility of this app

Skip link, visible 3 px focus ring, landmarks, focus moved to the heading on route change, live region that announces only agent results, 44 px targets, no keyboard trap in the demo frame (Escape leaves it, or two presses where the page needs the first one itself, and this is written next to it).

## Choices made while building

| Plan above | What the app does | Reason |
| --- | --- | --- |
| `/results` shows three rows, one per method | One card per page group, each with a row per method. Pages the swarm had never met come first, from the failed first round to now. A switch asks three questions: who can finish, how many barriers were fixed, did a repair break anything. | Only a first meeting says something about new pages. Known pages must not look the same. |
| Unit of a results row | Pages. Grey means that the page worked before. A sentence under the rows counts only the pages that were stuck. | A page that already worked says nothing about the repair. |
| On a phone the agents are in a sheet | They sit under the page and scroll with it | The page and the agent that is acting stay visible together, and nothing covers the page. |
| Numbered dots on the controls | Dots sit beside the controls, in the margin when there is room | A dot on top of a small button hid its label. |
| Result: diff and test log below | Also a table with each step before and after, and the number of keys pressed | It shows what changed for the person without reading code. |
| Navigation shows four items | A small **Demo** or GPT label sits next to the language button | Visitors can see whether a language model takes part. |
| No mention of a person's part | **Needs a person** lists what the swarm cannot judge, such as what a picture shows | The app does not make up a description and does not count such a page as passed. |

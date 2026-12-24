# Held-out pages: authoring notes

## Author and independence

- Written on 2026-12-24 by Claude Sonnet 5.6 (model `claude-sonnet-5-6`, effort `high`), running in Claude Code CLI as an Orca dispatched worker.
- The author had only the task brief (page format, barrier kinds, content rules). No AccessSwarm engine code, development page, test, other worktree or project memory was opened.
- The pages follow patterns common on real service sites. They were not tuned towards or away from any particular repair technique.
- All organisations, people, addresses and numbers are invented.

## Method

Twelve separate pages, each with its own layout, stylesheet and scripting style (`addEventListener`, `onclick` attributes, event delegation, class toggling, state in JavaScript variables, layout tables, `details`/`summary`, native `dialog`). Eight are in Traditional Chinese and four in English.

- 7 pages: the keyboard task cannot be finished (9 distinct blocking kinds).
- 3 pages: the keyboard task finishes, but there are low-vision, screen-reader or colour problems.
- 2 pages: accessible apart from one minor issue, to expose false positives.

## Conventions for `seeded`

- When a barrier repeats across sibling elements, `seeded` lists only the element on the task path, or the widget trigger. The siblings are named in the table below.
- For a blocked page, a seeded selector is the element where the keyboard task actually stops.
- `#hold-macro` exists only after a course has been chosen. All other seeded selectors are in the DOM at load.

## Pages

| Page | Topic | Seeded barriers | Manual fix (one line) |
| --- | --- | --- | --- |
| `tenant-repair` | Rental repair request | `custom-select` `#cat-trigger` (its options too); `click-only-upload` `#photo-drop` | Make the dropdown trigger, options and upload zone focusable and activate them on Enter/Space. |
| `bus-monthly-pass` | Bus monthly pass renewal | `custom-select` `#zone-trigger` (its options too); `failed-submit` `#buy` | Add keyboard operation to the dropdown, and run the purchase on keyboard activation, not only on `pointerup`. |
| `city-pool-lanes` | Municipal pool lane booking | `hover-menu` `#menu-online`; `unreachable-control` `#slot-sat-18` (all free slot cells) | Open the menu on button activation and make free cells focusable buttons. |
| `council-ballot` | Community ranking ballot | `drag-only-ordering` `#item-light` (all four items) | Make items focusable and move them with the arrow keys. |
| `vaccine-booking` | Vaccination appointment | `focus-trap` `#health-notes` | Stop intercepting Tab and Shift+Tab in the text area. |
| `textbook-exchange` | Second-hand textbook hold | `unreachable-menu` `#course-menu` (its items too); `failed-activation` `#hold-macro` (every "Hold this copy") | Make the menu keyboard operable and handle Enter/Space on the `role="button"` elements. |
| `parking-permit` | Resident parking permit | `failed-activation` `#start-date`; `unreachable-control` `#day-2027-01-11` (every selectable day) | Open the calendar on Enter/Space and make selectable days focusable and activatable. |
| `library-renewals` | Library loan renewal | `missing-label` `#reader-no`, `#reader-pin`; `colour-only-status` `#st-1`, `#st-2`, `#st-3`; `very-small-text` `#renew-rules` | Label the fields, add status text beside each lamp and enlarge the rules text. |
| `museum-audio-guide` | Audio guide reservation | `missing-alt` three exhibit images; `low-contrast` `#price-note`; `removed-focus-ring` `#reserve` | Add alt text, darken the price note and remove the `outline: none` rule. |
| `afterschool-clubs` | After-school club sign-up | `silent-error` `#form-error`; `low-contrast` `#fee-note` | Give the error container `role="alert"` and darken the fee note. |
| `school-lunch` | Lunch order form | `very-small-text` `#lunch-footnote` | Raise the footnote to 13px. |
| `parent-teacher-meeting` | Parent-teacher meeting slot | `missing-alt` `#school-crest` | Add `alt=""` to the decorative crest. |

## Verification

A Playwright (Chromium) script kept outside the repository checked that:

1. All 12 files pass the `siteSchema` from the brief, ids are unique and each page is 6 to 40 KB, self-contained and free of external requests and page errors.
2. Every task completes with the mouse on the original page.
3. With real key presses only (Tab, Shift+Tab, Enter, Space, ArrowUp, typed characters), the 7 blocked pages stop at a seeded element and the other 5 complete.
4. After the manual fixes the same keyboard steps and the mouse steps complete on all pages. On the blocked pages, leaving any one blocking barrier unfixed still stops the task at that element.
5. axe-core 4.14.1, run at load and after each step, reports only seeded elements, and nothing once fixed. Separate checks cover text under 12px, missing focus outlines and messages from an empty submit that are not announced.

## Known limitations

- Success predicates depend on the page's own state (`data-open`, DOM order, confirmation text). A repair that shows a menu by CSS alone, or reorders with extra buttons in place of ArrowUp on the item, would not satisfy the step.
- `drag-only-ordering` steps use `arrow-up`; a mouse runner has to drag the item onto `success.other`.
- Radio steps target the first radio of each group, because Tab reaches only that one in an unchecked group.
- Native `select` steps were driven by type-ahead key events (CDP `Input.dispatchKeyEvent` for Chinese labels). In headless Chromium on macOS, arrow keys do not change a closed `select`, and `keyboard.type` does not trigger type-ahead for Chinese text.
- axe-core does not detect most of the interaction barriers, `colour-only-status`, `very-small-text`, `silent-error` or `removed-focus-ring`; those rest on the checks above and on reading the source.
- Chromium only. No screen reader, other browser or human participant was used.
